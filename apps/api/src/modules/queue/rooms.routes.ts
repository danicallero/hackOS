import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS } from "@hackos/shared/events";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { PoolClient } from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import {
  getRequestAuthorizationContext,
  requireAnyCapability,
  requireCapability,
  userHasCapability,
} from "../../lib/capabilities.js";
import {
  assertFixtureQueueScope,
  assertFixtureRoomEnterpriseScope,
} from "../../lib/fixture-queue-scope.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { requestLiveActivitySync } from "../../lib/live-activities-kick.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";
import { actor, auditRequest } from "./actor.js";
import {
  broadcastQueueEvent,
  broadcastQueueEventWithMarker,
  queueFixtureMarker,
} from "./broadcast.js";
import {
  accessibleRoomIds,
  requireRoomAccessOrCapability,
  requireRoomJudgeOrCapability,
  requireRoomListAccess,
} from "./contextual-access.js";
import { listManageableQueueGroups } from "./group-merge.js";
import { authorizeRoomCapacity } from "./groups.routes.js";
import { notifyQueueTopologyChanged } from "./notify.js";
import { scheduleTopUp, scheduleTopUps } from "./pump.js";
import { roomStates } from "./reads.js";
import { ROOM_COLUMNS_SQL } from "./room-columns.js";
import { roomTextsOf, roomTextValues } from "./room-texts.js";
import {
  assignRoomEnterpriseBody,
  challengeIdParam,
  createRoomBody,
  enqueueChallengeBody,
  queueSettingsBody,
  roomIdParam,
  roomQueueStateBody,
  updateRoomBody,
} from "./schemas.js";
import { enqueueChallenge, pauseRoom, resumeRoom, switchAllRooms } from "./service.js";
import { saveQueueSettings } from "./settings.js";
import { roomWaitingCapacity, setRoomWaitingCapacity } from "./waiting-capacity.js";

type QueueTopologySnapshot = {
  queueGroupIds: number[];
  challengeIds: number[];
};

async function captureQueueTopology(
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

async function emitQueueTopologyChanged(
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
async function lockRoomAndServingQueues(client: PoolClient, userId: number, roomId: number) {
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

async function upsertRoomEnterprise(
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

async function assignRoomToEnterprisePool(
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

async function removeRoomFromEnterprisePool(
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

/** H46: null when the room already belongs there; assigning again would drop its serving queue. */
async function moveRoomToEnterprise(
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

async function announceRoomMove(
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

export function registerRoomsRoutes(app: FastifyInstance): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    "/api/queue/rooms",
    {
      preHandler: [requireCapability(CAPABILITIES.QUEUE_ADMIN), idempotencyGuard],
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
      schema: {
        body: createRoomBody,
        summary: "Create a judging room",
        description:
          "Creates a named judging room in the paused state. The name and the optional location are one text or one per language (`nameI18n`, `locationI18n`); the room's numeric id is its stable internal identifier. With `enterpriseId` the room also joins that enterprise's pool in the same transaction, as in `POST /api/queue/rooms/:roomId/enterprise`; if that fails, no room is created.",
      },
    },
    async (req, reply) => {
      const userId = actor(req.userId);
      const { room, move } = await withTransaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO rooms (name, name_i18n, location, location_i18n)
           VALUES ($1, $2, $3, $4) RETURNING ${ROOM_COLUMNS_SQL}`,
          roomTextValues(req.body),
        );
        // A room auto-fills only after a judge or operator resumes it.
        await client.query(`INSERT INTO room_queue_state (room_id, is_paused) VALUES ($1, true)`, [
          rows[0].id,
        ]);
        await audit(client, {
          actorId: userId,
          entityType: "room",
          entityId: rows[0].id,
          action: "create",
          after: roomTextsOf(rows[0]),
          ...auditRequest(req),
        });
        const move = await moveRoomToEnterprise(
          client,
          userId,
          rows[0].id,
          req.body.enterpriseId ?? null,
          auditRequest(req),
        );
        return { room: rows[0], move };
      });
      await announceRoomMove(room.id, move);
      reply.code(201);
      return room;
    },
  );

  typed.get(
    "/api/queue/rooms",
    {
      preHandler: requireRoomListAccess,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "room-list",
        },
      },
      schema: {
        summary: "List judging rooms",
        description:
          "Lists the rooms of the viewed edition visible to the caller, including their operational status, the queue (group) they serve and the enterprise room pool they belong to when assigned.",
      },
    },
    async (req) => {
      const roomIds = await accessibleRoomIds(req);
      if (roomIds === null) {
        const { rows } = await pool.query(
          `SELECT ${ROOM_COLUMNS_SQL}, re.enterprise_id, e.name AS enterprise_name,
                  (SELECT string_agg(qg.display_name, ', ' ORDER BY qg.display_name)
                     FROM room_queue_groups rqg JOIN queue_groups qg ON qg.id = rqg.queue_group_id
                    WHERE rqg.room_id = rooms.id) AS queue_name
             FROM rooms
             LEFT JOIN room_enterprises re ON re.room_id = rooms.id
             LEFT JOIN enterprises e ON e.id = re.enterprise_id
            WHERE rooms.event_key = current_edition()
            ORDER BY rooms.id ASC`,
        );
        return rows;
      }

      const { rows } = await pool.query(
        `SELECT ${ROOM_COLUMNS_SQL}, re.enterprise_id, e.name AS enterprise_name,
                (SELECT string_agg(qg.display_name, ', ' ORDER BY qg.display_name)
                   FROM room_queue_groups rqg JOIN queue_groups qg ON qg.id = rqg.queue_group_id
                  WHERE rqg.room_id = rooms.id) AS queue_name
           FROM rooms
           LEFT JOIN room_enterprises re ON re.room_id = rooms.id
           LEFT JOIN enterprises e ON e.id = re.enterprise_id
          WHERE rooms.id = ANY($1) AND rooms.event_key = current_edition()
          ORDER BY rooms.id ASC`,
        [roomIds],
      );
      return rows;
    },
  );

  typed.get(
    "/api/queue/rooms/:roomId",
    {
      preHandler: requireRoomAccessOrCapability(
        CAPABILITIES.QUEUE_OPERATE,
        CAPABILITIES.QUEUE_ADMIN,
      ),
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "room-read",
          resource: { source: "params", field: "roomId" },
        },
      },
      schema: {
        params: roomIdParam,
        summary: "Read a judging room",
        description: "Returns one room and its current queue-control state.",
      },
    },
    async (req) => {
      const room = (
        await pool.query(
          `SELECT ${ROOM_COLUMNS_SQL} FROM rooms WHERE id = $1 AND event_key = current_edition()`,
          [req.params.roomId],
        )
      ).rows[0];
      if (!room) throw new NotFoundError("Room not found");
      const state = (await roomStates([req.params.roomId])).get(req.params.roomId);
      return { ...room, queueState: state };
    },
  );

  typed.patch(
    "/api/queue/rooms/:roomId",
    {
      preHandler: [requireCapability(CAPABILITIES.QUEUE_ADMIN), idempotencyGuard],
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
      schema: {
        params: roomIdParam,
        body: updateRoomBody,
        summary: "Update a judging room",
        description:
          "Updates the room's name and optional location (one text, or one per language in `nameI18n` and `locationI18n`) or the enterprise it belongs to. Pausing and resuming have their own routes. Everything is saved in one transaction or not at all. Changing `enterpriseId` works as `POST` and `DELETE /api/queue/rooms/:roomId/enterprise` do: the room stops serving its queue, and serves the new enterprise's only queue when it has exactly one. Sending the current enterprise changes nothing. The numeric room id remains unchanged.",
      },
    },
    async (req) => {
      const fields = req.body;
      const userId = actor(req.userId);
      const { roomId } = req.params;
      const { room, move } = await withTransaction(async (client) => {
        // Before the room's own lock: queue groups are locked first.
        const move =
          fields.enterpriseId === undefined
            ? null
            : await moveRoomToEnterprise(
                client,
                userId,
                roomId,
                fields.enterpriseId,
                auditRequest(req),
              );
        const existing = (
          await client.query(
            `SELECT * FROM rooms WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
            [roomId],
          )
        ).rows[0];
        if (!existing) throw new NotFoundError("Room not found");
        await assertFixtureQueueScope(client, userId, "room", roomId);
        const { rows } = await client.query(
          `UPDATE rooms SET name = $1, name_i18n = $2, location = $3, location_i18n = $4
            WHERE id = $5 RETURNING ${ROOM_COLUMNS_SQL}`,
          [...roomTextValues(fields, existing), roomId],
        );
        await audit(client, {
          actorId: userId,
          entityType: "room",
          entityId: roomId,
          action: "update",
          before: roomTextsOf(existing),
          after: roomTextsOf(rows[0]),
          ...auditRequest(req),
        });
        return { room: rows[0], move };
      });
      await announceRoomMove(roomId, move);
      return room;
    },
  );

  // H29, H46: never erases judging history.
  typed.delete(
    "/api/queue/rooms/:roomId",
    {
      preHandler: [requireCapability(CAPABILITIES.QUEUE_ADMIN), idempotencyGuard],
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
      schema: {
        params: roomIdParam,
        summary: "Delete an unused judging room",
        description:
          "Permanently deletes a room and its enterprise, serving-queue, and control-state assignments. Refuses with 409 when queue entries or judging sessions reference the room, preserving operational and judging history. Requires queue administration; missing rooms return 404. Idempotency-Key replays a completed deletion.",
      },
    },
    async (req) => {
      const { roomId } = req.params;
      const userId = actor(req.userId);
      const result = await withTransaction(async (client) => {
        const room = await lockRoomAndServingQueues(client, userId, roomId);
        const { rows } = await client.query(
          `SELECT EXISTS(SELECT 1 FROM queue_entries WHERE assigned_room_id = $1)
               OR EXISTS(SELECT 1 FROM judging_session WHERE room_id = $1) AS in_use`,
          [roomId],
        );
        if (rows[0].in_use) {
          throw new ConflictError(
            "Rooms with assigned teams or judging history cannot be deleted",
            { roomId },
          );
        }
        const marker = await queueFixtureMarker(client, "room", roomId);
        const serving = (
          await client.query(`SELECT * FROM room_queue_groups WHERE room_id = $1`, [roomId])
        ).rows[0];
        const enterprise = (
          await client.query(`SELECT * FROM room_enterprises WHERE room_id = $1`, [roomId])
        ).rows[0];
        const beforeTopology = await captureQueueTopology(client, [serving?.queue_group_id]);
        await client.query(`DELETE FROM room_queue_groups WHERE room_id = $1`, [roomId]);
        await client.query(`DELETE FROM rooms WHERE id = $1 AND event_key = current_edition()`, [
          roomId,
        ]);
        await audit(client, {
          actorId: userId,
          entityType: "room",
          entityId: roomId,
          action: "delete",
          // H53: flat, so the name outlives the room.
          before: {
            ...room,
            enterpriseId: enterprise?.enterprise_id,
            queueGroupId: serving?.queue_group_id,
          },
          ...auditRequest(req),
        });
        return { marker, beforeTopology };
      });
      await broadcastQueueEventWithMarker(result.marker, EVENTS.QUEUE_ROOM_CHANGED, { roomId });
      await emitQueueTopologyChanged(result.beforeTopology, {
        queueGroupIds: [],
        challengeIds: [],
      });
      return { ok: true };
    },
  );

  // H46: global queue/sponsor admins or reps of the group's enterprise.
  typed.get(
    "/api/queue/groups",
    {
      config: { routeAccessPolicy: { kind: "authenticated" } },
      schema: {
        summary: "List manageable judging queues",
        description:
          "Every judging queue the caller may manage, with the owning enterprise's name and branding, the challenges feeding it, the rooms serving it, its merged judging form, and whether judging has already started for it. `teams` is the teams still in the queue or evaluated; `evaluatedTeams` out of `totalTeams` is the progress the judging desk shows, where withdrawn and disqualified teams stay in the total. The list is the caller's own scope: global queue/sponsor administrators see every queue on the platform, a sponsor representative sees only their own enterprises', and anyone else sees none. Backs both the room-assignment picker and the all-queues management view.",
      },
    },
    async (req) => {
      const userId = actor(req.userId);
      const admin =
        (await userHasCapability(getRequestAuthorizationContext(req), CAPABILITIES.QUEUE_ADMIN)) ||
        (await userHasCapability(
          getRequestAuthorizationContext(req),
          CAPABILITIES.SPONSORS_MANAGE,
        ));
      return { groups: await listManageableQueueGroups(userId, admin) };
    },
  );

  // H46: pooling a room into an enterprise is venue planning, so global admins only; which
  // of its queues the room serves is set on that queue.
  typed.post(
    "/api/queue/rooms/:roomId/enterprise",
    {
      preHandler: [requireCapability(CAPABILITIES.QUEUE_ADMIN), idempotencyGuard],
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
      schema: {
        params: roomIdParam,
        body: assignRoomEnterpriseBody,
        summary: "Assign a room to an enterprise's room pool",
        description:
          "Puts the room in the enterprise's room pool, replacing any previous enterprise (a room belongs to one enterprise at a time). If the enterprise runs exactly one queue, the room is also wired to serve it automatically; if it runs none or several, no queue is auto-assigned — that is decided per-queue from Judging queues instead. Global-admin only.",
      },
    },
    async (req, reply) => {
      const { roomId } = req.params;
      const { enterpriseId } = req.body;
      const userId = actor(req.userId);

      const result = await withTransaction((client) =>
        assignRoomToEnterprisePool(client, userId, roomId, enterpriseId, auditRequest(req)),
      );
      await announceRoomMove(roomId, result);
      reply.code(201);
      return {
        roomId: result.roomId,
        enterpriseId: result.enterpriseId,
        queueGroupId: result.queueGroupId,
      };
    },
  );

  typed.delete(
    "/api/queue/rooms/:roomId/enterprise",
    {
      preHandler: requireCapability(CAPABILITIES.QUEUE_ADMIN),
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
      schema: {
        params: roomIdParam,
        summary: "Remove a room from its enterprise's room pool",
        description:
          "Takes the room out of its enterprise's pool and, if it was serving a queue, stops it from serving that too — a room outside an enterprise's pool cannot be pointed at one of its queues. Same permissions as assigning it.",
      },
    },
    async (req) => {
      const { roomId } = req.params;
      const userId = actor(req.userId);
      const result = await withTransaction((client) =>
        removeRoomFromEnterprisePool(client, userId, roomId, auditRequest(req)),
      );
      await announceRoomMove(roomId, result);
      return { ok: true };
    },
  );

  typed.patch(
    "/api/queue/rooms/:roomId/state",
    {
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "room-capacity-manage",
          resource: { source: "params", field: "roomId" },
        },
      },
      schema: {
        params: roomIdParam,
        body: roomQueueStateBody,
        summary: "Update room waiting quota",
        description:
          "Sets how many called teams wait at this room's door. When several rooms serve its queue the value is only this room's, and `null` returns it to the queue's; a queue with a single room has one value, so it changes the queue's. Moving the room to another queue clears its own value. Permitted for whoever may edit the queue it serves: a global queue/sponsor administrator or a representative of the queue's enterprise. Refused with 409 while the room serves no queue, or if it moves to another queue meanwhile. Judging pace is the track target, set on the track (H29, H46, H53).",
      },
    },
    async (req) => {
      const userId = actor(req.userId);
      const { roomId } = req.params;
      const authorizedQueueId = await authorizeRoomCapacity(req, roomId);
      const after = await withTransaction(async (client) => {
        await lockRoomAndServingQueues(client, userId, roomId);
        const before = await roomWaitingCapacity(client, roomId);
        if (!before) {
          throw new ConflictError("The room serves no queue", {
            roomId,
            code: ERROR_REASONS.ROOM_WITHOUT_QUEUE,
          });
        }
        const { queue_group_id: queueGroupId } = before;
        if (queueGroupId !== authorizedQueueId) {
          throw new ConflictError("The room now serves another queue", { roomId });
        }
        await setRoomWaitingCapacity(client, { roomId, queueGroupId }, req.body.maxInWaitingArea);
        const after = await roomWaitingCapacity(client, roomId);
        await audit(client, {
          actorId: userId,
          entityType: "room",
          entityId: roomId,
          action: "queue_state",
          before,
          after,
          ...auditRequest(req),
        });
        return { ...before, ...after };
      });
      await broadcastQueueEvent(
        pool,
        "queueGroup",
        after.queue_group_id,
        EVENTS.QUEUE_ROOM_CHANGED,
        { queueGroupId: after.queue_group_id },
      );
      return after;
    },
  );

  // H35
  typed.post(
    "/api/queue/rooms/:roomId/pause",
    {
      preHandler: [
        requireRoomJudgeOrCapability(
          CAPABILITIES.QUEUE_OPERATE,
          CAPABILITIES.JUDGE_PANEL,
          CAPABILITIES.QUEUE_ADMIN,
        ),
        idempotencyGuard,
      ],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "room-operate",
          resource: { source: "params", field: "roomId" },
        },
      },
      schema: {
        summary: "Pause a room",
        description:
          "Called teams go back to the top of their challenge queue in arrival order without a no-show penalty; teams already in the room or presenting finish normally, and call-next skips the room until it resumes. Repeating it on a paused room is a no-op. Allowed for queue operators, queue administrators, panel judges and judges of the room's enterprise (H35).",
        params: roomIdParam,
      },
    },
    async (req) => {
      const userId = actor(req.userId);
      await pauseRoom(req.params.roomId, userId);
      return { roomId: req.params.roomId, isPaused: true };
    },
  );

  typed.post(
    "/api/queue/rooms/:roomId/resume",
    {
      preHandler: [
        requireRoomJudgeOrCapability(
          CAPABILITIES.QUEUE_OPERATE,
          CAPABILITIES.JUDGE_PANEL,
          CAPABILITIES.QUEUE_ADMIN,
        ),
        idempotencyGuard,
      ],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "room-operate",
          resource: { source: "params", field: "roomId" },
        },
      },
      schema: {
        summary: "Resume a room",
        description:
          "Reopens a paused room and refills its waiting area immediately instead of waiting for the next pump tick. Allowed for the same callers as pause (H35).",
        params: roomIdParam,
      },
    },
    async (req) => {
      const userId = actor(req.userId);
      await resumeRoom(req.params.roomId, userId);
      // H35: fill at once, not on the next tick.
      await scheduleTopUp(req.params.roomId);
      return { roomId: req.params.roomId, isPaused: false };
    },
  );

  // H35
  for (const isPaused of [true, false]) {
    typed.post(
      isPaused ? "/api/queue/rooms/pause-all" : "/api/queue/rooms/resume-all",
      {
        preHandler: [requireCapability(CAPABILITIES.QUEUE_ADMIN), idempotencyGuard],
        config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
        schema: {
          summary: isPaused ? "Pause every room" : "Resume every room",
          description: isPaused
            ? "Pauses every running room of the edition in one transaction, each exactly as when paused alone: called teams go back to the top of their queue in arrival order, and teams already inside finish normally. Rooms already paused do not change. Returns the rooms that changed. Queue administrators only (H35)."
            : "Reopens every paused room of the edition in one transaction and then refills their waiting areas. Rooms already running do not change. Returns the rooms that changed. Queue administrators only (H35).",
        },
      },
      async (req) => {
        const roomIds = await switchAllRooms(actor(req.userId), isPaused);
        if (!isPaused) await scheduleTopUps(roomIds);
        return { roomIds, isPaused };
      },
    );
  }

  typed.get(
    "/api/queue/settings",
    {
      preHandler: requireAnyCapability(CAPABILITIES.QUEUE_OPERATE, CAPABILITIES.QUEUE_ADMIN),
      config: {
        routeAccessPolicy: {
          kind: "capability",
          anyOf: [CAPABILITIES.QUEUE_OPERATE, CAPABILITIES.QUEUE_ADMIN],
        },
      },
      schema: {
        summary: "Read queue settings",
        description:
          "The singleton judging configuration: window, rest between rooms (`handoff_buffer_minutes`, 0 for none), when teams can start choosing their time (`wish_opens_at`, null for no wait), pre-call ETA and called-too-long threshold.",
      },
    },
    async () => (await pool.query(`SELECT * FROM queue_settings WHERE id = 1`)).rows[0],
  );

  typed.patch(
    "/api/queue/settings",
    {
      preHandler: requireCapability(CAPABILITIES.QUEUE_ADMIN),
      config: {
        routeAccessPolicy: {
          kind: "capability",
          capability: CAPABILITIES.QUEUE_ADMIN,
          edition: "current",
        },
      },
      schema: {
        summary: "Update queue settings",
        description:
          "Judging window, rest between rooms (0 to 60 minutes, applied from the next call), when teams can start choosing when to present (`wishOpensAt`, before the judging starts; null for no wait), pre-call ETA, requeue prompt default and the called-too-long threshold. Fields left out keep their value. Audited, and the queue Live Activity is resynced (H38, H53).",
        body: queueSettingsBody,
      },
    },
    async (req) => {
      const row = await withTransaction((client) =>
        saveQueueSettings(client, actor(req.userId), req.body),
      );
      // #966, H38: the judging window gates the queue Live Activity.
      await requestLiveActivitySync();
      return row;
    },
  );

  typed.post(
    "/api/queue/challenges/:challengeId/enqueue",
    {
      preHandler: [requireCapability(CAPABILITIES.QUEUE_ADMIN), idempotencyGuard],
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
      schema: {
        summary: "Enqueue a challenge's projects",
        description:
          "Creates queue entries for the given projects, or for every submitted project of the challenge when `repoIds` is omitted. Projects already queued are returned in `alreadyQueued`; the call is safe to repeat.",
        params: challengeIdParam,
        body: enqueueChallengeBody,
      },
    },
    async (req) => {
      const userId = actor(req.userId);
      return enqueueChallenge(req.params.challengeId, userId, req.body.repoIds);
    },
  );
}
