import { EVENTS } from "@hackos/shared/events";
import type { LocalizedRoom } from "@hackos/shared/localized-text";
import type { PoolClient } from "pg";
import { pool, type Queryable } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import {
  assertFixtureQueueScope,
  assertFixtureRoomEnterpriseScope,
} from "../../lib/fixture-queue-scope.js";
import { NotFoundError } from "../../runtime/errors.js";
import type { auditRequest } from "./actor.js";
import { broadcastQueueEvent } from "./broadcast.js";
import { notifyQueueTopologyChanged } from "./notify.js";
import { scheduleTopUp } from "./pump.js";
import { ROOM_COLUMNS_SQL } from "./room-columns.js";
import { lockRoom, type RoomRow } from "./room-lock.js";
import { roomTextsOf, roomTextValues } from "./room-texts.js";

/** H29, H46: creating a room and changing the company and the queue it works for. */

type QueueTopologySnapshot = {
  queueGroupIds: number[];
  challengeIds: number[];
};

export async function captureQueueTopology(
  client: Queryable,
  queueGroupIds: readonly (number | null | undefined)[],
): Promise<QueueTopologySnapshot> {
  const ids = [...new Set(queueGroupIds.filter((id): id is number => Number.isFinite(id)))];
  if (ids.length === 0) return { queueGroupIds: [], challengeIds: [] };
  const { rows } = await client.query(
    `SELECT challenge_id
       FROM queue_group_challenges
      WHERE queue_group_id = ANY($1::int[])`,
    [ids],
  );
  return {
    queueGroupIds: ids,
    challengeIds: [...new Set(rows.map((row) => Number(row.challenge_id)))],
  };
}

export async function emitQueueTopologyChanged(
  before: QueueTopologySnapshot,
  after: QueueTopologySnapshot,
): Promise<void> {
  const groupIds = [...new Set([...before.queueGroupIds, ...after.queueGroupIds])];
  await Promise.all(
    groupIds.map((queueGroupId) =>
      broadcastQueueEvent(pool, "queueGroup", queueGroupId, EVENTS.QUEUE_ROOM_CHANGED, {
        queueGroupId,
      }),
    ),
  );
  await notifyQueueTopologyChanged(pool, {
    oldQueueGroupIds: before.queueGroupIds,
    newQueueGroupIds: after.queueGroupIds,
    oldChallengeIds: before.challengeIds,
    newChallengeIds: after.challengeIds,
  });
}

type AuditRequestContext = ReturnType<typeof auditRequest>;

/** Groups are locked before rooms, the order queue-group mutations use. */
export async function lockRoomAndServingQueues(
  client: PoolClient,
  userId: number,
  roomId: number,
): Promise<RoomRow> {
  await client.query(
    `SELECT id FROM queue_groups
      WHERE id = (SELECT queue_group_id FROM rooms WHERE id = $1) FOR UPDATE`,
    [roomId],
  );
  const room = await lockRoom(client, roomId);
  await assertFixtureQueueScope(client, userId, "room", roomId);
  return room;
}

/**
 * Groups are locked before rooms, the order queue-group mutations use. A split/merge may
 * commit while waiting, so the groups are re-read after locking.
 */
async function lockEnterpriseQueueGroups(
  client: PoolClient,
  roomId: number,
  enterpriseId: number,
): Promise<Array<{ id: number }>> {
  await client.query(
    `SELECT id FROM queue_groups
      WHERE enterprise_id = $1 OR id = (SELECT queue_group_id FROM rooms WHERE id = $2)
      ORDER BY id FOR UPDATE`,
    [enterpriseId, roomId],
  );
  const { rows } = await client.query<{ id: number }>(
    `SELECT id FROM queue_groups WHERE enterprise_id = $1 ORDER BY id`,
    [enterpriseId],
  );
  return rows;
}

async function lockRoomAndEnterprise(client: PoolClient, roomId: number, enterpriseId: number) {
  const roomExists = (
    await client.query(`SELECT id FROM rooms WHERE id = $1 AND event_key = current_edition()`, [
      roomId,
    ])
  ).rows[0];
  if (!roomExists) throw new NotFoundError("Room not found", { roomId });
  const enterprise = (
    await client.query(
      `SELECT id FROM enterprises WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
      [enterpriseId],
    )
  ).rows[0];
  if (!enterprise) throw new NotFoundError("Company not found", { enterpriseId });
}

/** The links as the audit log has always kept them. */
const enterpriseLink = (room: RoomRow) =>
  room.enterprise_id === null
    ? undefined
    : {
        room_id: room.id,
        enterprise_id: room.enterprise_id,
        assigned_at: room.enterprise_assigned_at,
        assigned_by: room.enterprise_assigned_by,
      };
const queueLink = (room: RoomRow) =>
  room.queue_group_id === null
    ? undefined
    : {
        room_id: room.id,
        queue_group_id: room.queue_group_id,
        assigned_at: room.queue_assigned_at,
        assigned_by: room.queue_assigned_by,
        max_in_waiting_area: room.max_in_waiting_area,
      };

export async function assignRoomToEnterprisePool(
  client: PoolClient,
  userId: number,
  roomId: number,
  enterpriseId: number,
  requestAudit: AuditRequestContext,
) {
  await lockRoomAndEnterprise(client, roomId, enterpriseId);
  const groups = await lockEnterpriseQueueGroups(client, roomId, enterpriseId);
  const before = await lockRoom(client, roomId);
  await assertFixtureRoomEnterpriseScope(client, userId, roomId, enterpriseId);
  // With 0 or several queues nobody can tell which one it serves, so it serves none.
  const queueGroupId = groups.length === 1 ? Number(groups[0]?.id) : null;
  const beforeTopology = await captureQueueTopology(client, [before.queue_group_id, queueGroupId]);
  await client.query(
    `UPDATE rooms
        SET enterprise_id = $2, enterprise_assigned_at = now(), enterprise_assigned_by = $4,
            queue_group_id = $3::int,
            queue_assigned_at = CASE WHEN $3::int IS NOT NULL THEN now() END,
            queue_assigned_by = CASE WHEN $3::int IS NOT NULL THEN $4::int END
      WHERE id = $1`,
    [roomId, enterpriseId, queueGroupId, userId],
  );
  const auditRoom = {
    actorId: userId,
    entityType: "room" as const,
    entityId: roomId,
    ...requestAudit,
  };
  await audit(client, {
    ...auditRoom,
    action: "assign_enterprise",
    before: enterpriseLink(before),
    after: { roomId, enterpriseId },
  });
  if (before.queue_group_id !== queueGroupId) {
    await audit(client, {
      ...auditRoom,
      action: queueGroupId === null ? "remove_queue_group" : "assign_queue_group",
      before: queueLink(before),
      after: queueGroupId === null ? undefined : { roomId, queueGroupId, enterpriseId },
    });
  }
  // Checked again after the write so replacing one side cannot hide a marker mismatch.
  await assertFixtureQueueScope(client, userId, "room", roomId);
  const afterTopology = await captureQueueTopology(client, [queueGroupId]);
  return { roomId, enterpriseId, queueGroupId, beforeTopology, afterTopology };
}

export async function removeRoomFromEnterprisePool(
  client: PoolClient,
  userId: number,
  roomId: number,
  requestAudit: AuditRequestContext,
) {
  const before = await lockRoomAndServingQueues(client, userId, roomId);
  const beforeTopology = await captureQueueTopology(client, [before.queue_group_id]);
  await client.query(
    `UPDATE rooms
        SET enterprise_id = NULL, enterprise_assigned_at = NULL, enterprise_assigned_by = NULL,
            queue_group_id = NULL
      WHERE id = $1`,
    [roomId],
  );
  const auditRoom = {
    actorId: userId,
    entityType: "room" as const,
    entityId: roomId,
    ...requestAudit,
  };
  await audit(client, {
    ...auditRoom,
    action: "remove_enterprise",
    before: enterpriseLink(before),
  });
  if (before.queue_group_id !== null) {
    await audit(client, { ...auditRoom, action: "remove_queue_group", before: queueLink(before) });
  }
  const afterTopology = {
    queueGroupIds: [],
    challengeIds: [],
  } satisfies QueueTopologySnapshot;
  return { queueGroupId: null, beforeTopology, afterTopology };
}

/** Paused: a room only calls teams after a judge or operator resumes it. */
export async function insertRoom(
  client: PoolClient,
  userId: number,
  texts: Parameters<typeof roomTextValues>[0],
  requestAudit: AuditRequestContext,
): Promise<LocalizedRoom & { id: number }> {
  const { rows } = await client.query(
    `INSERT INTO rooms (name, name_i18n, location, location_i18n)
     VALUES ($1, $2, $3, $4) RETURNING ${ROOM_COLUMNS_SQL}`,
    roomTextValues(texts),
  );
  await audit(client, {
    actorId: userId,
    entityType: "room",
    entityId: rows[0].id,
    action: "create",
    after: roomTextsOf(rows[0]),
    ...requestAudit,
  });
  return rows[0];
}

/** H46: null when the room already belongs there; assigning again would drop its serving queue. */
export async function moveRoomToEnterprise(
  client: PoolClient,
  userId: number,
  roomId: number,
  enterpriseId: number | null,
  requestAudit: AuditRequestContext,
) {
  const { rows } = await client.query<{ enterprise_id: number | null }>(
    `SELECT enterprise_id FROM rooms WHERE id = $1`,
    [roomId],
  );
  if ((rows[0]?.enterprise_id ?? null) === enterpriseId) return null;
  return enterpriseId === null
    ? removeRoomFromEnterprisePool(client, userId, roomId, requestAudit)
    : assignRoomToEnterprisePool(client, userId, roomId, enterpriseId, requestAudit);
}

export async function announceRoomMove(
  roomId: number,
  move: {
    queueGroupId: number | null;
    beforeTopology: QueueTopologySnapshot;
    afterTopology: QueueTopologySnapshot;
  } | null,
): Promise<void> {
  if (!move) return;
  await emitQueueTopologyChanged(move.beforeTopology, move.afterTopology);
  if (move.queueGroupId != null) await scheduleTopUp(roomId);
}
