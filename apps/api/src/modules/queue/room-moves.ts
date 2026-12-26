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
export async function lockRoomAndServingQueues(client: PoolClient, userId: number, roomId: number) {
  const { rows: serving } = await client.query<{ queue_group_id: number }>(
    `SELECT queue_group_id FROM room_queue_groups WHERE room_id = $1`,
    [roomId],
  );
  if (serving.length) {
    await client.query(
      `SELECT id FROM queue_groups WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
      [serving.map((row) => row.queue_group_id)],
    );
  }
  const { rows } = await client.query(
    `SELECT ${ROOM_COLUMNS_SQL} FROM rooms WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
    [roomId],
  );
  if (!rows[0]) throw new NotFoundError("Room not found", { roomId });
  await assertFixtureQueueScope(client, userId, "room", roomId);
  return rows[0];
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
  const { rows: servingSnapshot } = await client.query<{ queue_group_id: number }>(
    `SELECT queue_group_id FROM room_queue_groups WHERE room_id = $1`,
    [roomId],
  );
  const { rows: targetGroupRows } = await client.query<{ id: number }>(
    `SELECT id FROM queue_groups WHERE enterprise_id = $1 ORDER BY id`,
    [enterpriseId],
  );
  const groupIdsToLock = [
    ...new Set([
      ...targetGroupRows.map((row) => Number(row.id)),
      ...servingSnapshot.map((row) => Number(row.queue_group_id)),
    ]),
  ]
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (groupIdsToLock.length) {
    await client.query(
      `SELECT id FROM queue_groups WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
      [groupIdsToLock],
    );
  }
  const { rows: currentTargetGroupRows } = await client.query<{ id: number }>(
    `SELECT id FROM queue_groups WHERE enterprise_id = $1 ORDER BY id`,
    [enterpriseId],
  );
  return currentTargetGroupRows;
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

export async function upsertRoomEnterprise(
  client: PoolClient,
  userId: number,
  roomId: number,
  enterpriseId: number,
  requestAudit: AuditRequestContext,
): Promise<void> {
  const beforePool = (
    await client.query(`SELECT * FROM room_enterprises WHERE room_id = $1 FOR UPDATE`, [roomId])
  ).rows[0];
  await client.query(
    `INSERT INTO room_enterprises (room_id, enterprise_id, assigned_by)
     VALUES ($1, $2, $3)
       ON CONFLICT (room_id) DO UPDATE
         SET enterprise_id = EXCLUDED.enterprise_id,
             assigned_by = EXCLUDED.assigned_by,
             assigned_at = now()`,
    [roomId, enterpriseId, userId],
  );
  await audit(client, {
    actorId: userId,
    entityType: "room",
    entityId: roomId,
    action: "assign_enterprise",
    before: beforePool,
    after: { roomId, enterpriseId },
    ...requestAudit,
  });
}

// Only an unambiguous serving queue is resolved.
async function syncServingQueue(
  client: PoolClient,
  userId: number,
  roomId: number,
  enterpriseId: number,
  groups: Array<{ id: number }>,
  requestAudit: AuditRequestContext,
) {
  const beforeServing = (
    await client.query(`SELECT * FROM room_queue_groups WHERE room_id = $1 FOR UPDATE`, [roomId])
  ).rows[0];
  const queueGroupId = groups.length === 1 ? Number(groups[0]?.id) : null;
  const beforeTopology = await captureQueueTopology(client, [
    beforeServing?.queue_group_id == null ? null : Number(beforeServing.queue_group_id),
    queueGroupId,
  ]);

  if (queueGroupId != null) {
    await client.query(
      `INSERT INTO room_queue_groups (room_id, queue_group_id, assigned_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (room_id) DO UPDATE
         SET queue_group_id = EXCLUDED.queue_group_id,
             assigned_by = EXCLUDED.assigned_by,
             assigned_at = now()`,
      [roomId, queueGroupId, userId],
    );
  } else if (beforeServing) {
    // 0 or several queues: a stale link must not point outside the room's new pool.
    await client.query(`DELETE FROM room_queue_groups WHERE room_id = $1`, [roomId]);
  }
  if (Number(beforeServing?.queue_group_id) !== queueGroupId) {
    await audit(client, {
      actorId: userId,
      entityType: "room",
      entityId: roomId,
      action: queueGroupId != null ? "assign_queue_group" : "remove_queue_group",
      before: beforeServing,
      after: queueGroupId != null ? { roomId, queueGroupId, enterpriseId } : undefined,
      ...requestAudit,
    });
  }
  return { queueGroupId, beforeTopology };
}

export async function assignRoomToEnterprisePool(
  client: PoolClient,
  userId: number,
  roomId: number,
  enterpriseId: number,
  requestAudit: AuditRequestContext,
) {
  await lockRoomAndEnterprise(client, roomId, enterpriseId);
  const groups = await lockEnterpriseQueueGroups(client, roomId, enterpriseId);
  const room = (
    await client.query(
      `SELECT id FROM rooms WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
      [roomId],
    )
  ).rows[0];
  if (!room) throw new NotFoundError("Room not found", { roomId });
  await assertFixtureRoomEnterpriseScope(client, userId, roomId, enterpriseId);
  await upsertRoomEnterprise(client, userId, roomId, enterpriseId, requestAudit);
  const { queueGroupId, beforeTopology } = await syncServingQueue(
    client,
    userId,
    roomId,
    enterpriseId,
    groups,
    requestAudit,
  );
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
  await lockRoomAndServingQueues(client, userId, roomId);
  const beforePool = (
    await client.query(`SELECT * FROM room_enterprises WHERE room_id = $1 FOR UPDATE`, [roomId])
  ).rows[0];
  const beforeServing = (
    await client.query(`SELECT * FROM room_queue_groups WHERE room_id = $1 FOR UPDATE`, [roomId])
  ).rows[0];
  const beforeTopology = await captureQueueTopology(client, [
    beforeServing?.queue_group_id == null ? null : Number(beforeServing.queue_group_id),
  ]);
  await client.query(`DELETE FROM room_queue_groups WHERE room_id = $1`, [roomId]);
  await client.query(`DELETE FROM room_enterprises WHERE room_id = $1`, [roomId]);
  await audit(client, {
    actorId: userId,
    entityType: "room",
    entityId: roomId,
    action: "remove_enterprise",
    before: beforePool,
    ...requestAudit,
  });
  if (beforeServing) {
    await audit(client, {
      actorId: userId,
      entityType: "room",
      entityId: roomId,
      action: "remove_queue_group",
      before: beforeServing,
      ...requestAudit,
    });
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
  await client.query(`INSERT INTO room_queue_state (room_id, is_paused) VALUES ($1, true)`, [
    rows[0].id,
  ]);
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
  const { rows } = await client.query<{ enterprise_id: number }>(
    `SELECT enterprise_id FROM room_enterprises WHERE room_id = $1`,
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
