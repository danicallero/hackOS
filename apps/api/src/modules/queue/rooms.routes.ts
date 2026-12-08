import { CAPABILITIES } from "@hackos/shared/capabilities";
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
import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.js";
import {
  assertFixtureQueueScope,
  assertFixtureRoomEnterpriseScope,
} from "../../lib/fixture-queue-scope.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { requestLiveActivitySync } from "../live-activities/kick.js";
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
import { notifyQueueTopologyChanged } from "./notify.js";
import { scheduleTopUp } from "./pump.js";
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
import { enqueueChallenge, pauseRoom, resumeRoom } from "./service.js";

type QueueTopologySnapshot = {
  queueGroupIds: number[];
  challengeIds: number[];
};

/** Snapshot queue memberships before/after room serving changes. */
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

/** Rooms, assignment admin, room/queue settings, enqueue (H29 admin surface). */
type AuditRequestContext = ReturnType<typeof auditRequest>;

// Queue-group mutations lock groups before rooms. Resolve the current
// serving link and target group set before taking the room lock so a
// concurrent queue-room update cannot deadlock this enterprise-pool
// assignment in the opposite order. A split/merge may have committed while
// the lock acquisition waited, so the enterprise's groups are re-read after
// those locks rather than trusting the pre-lock snapshot.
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
    await client.query(`SELECT id FROM enterprises WHERE id = $1 FOR UPDATE`, [enterpriseId])
  ).rows[0];
  if (!enterprise) throw new NotFoundError("Enterprise not found", { enterpriseId });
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

// Auto-resolve the serving queue only when it is unambiguous.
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
    // Ambiguous (0 or >1 queues) — clear a stale serving link rather
    // than leave the room pointed at a queue outside its new pool.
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
  // Re-read the complete graph before committing so an existing-room
  // marker mismatch can never be hidden by replacing one side of it.
  await assertFixtureQueueScope(client, userId, "room", roomId);
  const afterTopology = await captureQueueTopology(client, [queueGroupId]);
  return { roomId, enterpriseId, queueGroupId, beforeTopology, afterTopology };
}

export function registerRoomsRoutes(app: FastifyInstance): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  // ── rooms CRUD ─────────────────────────────────────────────────────────
  typed.post(
    "/api/queue/rooms",
    {
      preHandler: requireCapability(CAPABILITIES.QUEUE_ADMIN),
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
      schema: {
        body: createRoomBody,
        summary: "Create a judging room",
        description:
          "Creates a named judging room in the paused state. Location is optional; the room's numeric id is its stable internal identifier.",
      },
    },
    async (req, reply) => {
      const { name, location } = req.body;
      const room = await withTransaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO rooms (name, location) VALUES ($1, $2) RETURNING *`,
          [name, location ?? null],
        );
        // A room is not eligible for auto-fill until a judge/operator explicitly
        // resumes it from the judging panel.
        await client.query(`INSERT INTO room_queue_state (room_id, is_paused) VALUES ($1, true)`, [
          rows[0].id,
        ]);
        await audit(client, {
          actorId: actor(req.userId),
          entityType: "room",
          entityId: rows[0].id,
          action: "create",
          after: { name: rows[0].name, location: rows[0].location },
          ...auditRequest(req),
        });
        return rows[0];
      });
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
          `SELECT rooms.*, re.enterprise_id, e.name AS enterprise_name,
                  (SELECT string_agg(qg.display_name, ', ' ORDER BY qg.display_name)
                     FROM room_queue_groups rqg JOIN queue_groups qg ON qg.id = rqg.queue_group_id
                    WHERE rqg.room_id = rooms.id) AS queue_name,
                  CASE WHEN rqs.is_paused THEN 'paused' ELSE 'active' END AS status
             FROM rooms
             LEFT JOIN room_queue_state rqs ON rqs.room_id = rooms.id
             LEFT JOIN room_enterprises re ON re.room_id = rooms.id
             LEFT JOIN enterprises e ON e.id = re.enterprise_id
            WHERE rooms.event_key = current_edition()
            ORDER BY rooms.id ASC`,
        );
        return rows;
      }

      const { rows } = await pool.query(
        `SELECT rooms.*, re.enterprise_id, e.name AS enterprise_name,
                (SELECT string_agg(qg.display_name, ', ' ORDER BY qg.display_name)
                   FROM room_queue_groups rqg JOIN queue_groups qg ON qg.id = rqg.queue_group_id
                  WHERE rqg.room_id = rooms.id) AS queue_name,
                CASE WHEN rqs.is_paused THEN 'paused' ELSE 'active' END AS status
           FROM rooms
           LEFT JOIN room_queue_state rqs ON rqs.room_id = rooms.id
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
        await pool.query(`SELECT * FROM rooms WHERE id = $1 AND event_key = current_edition()`, [
          req.params.roomId,
        ])
      ).rows[0];
      if (!room) throw new NotFoundError("Room not found");
      const state = (
        await pool.query(`SELECT * FROM room_queue_state WHERE room_id = $1`, [req.params.roomId])
      ).rows[0];
      return { ...room, queueState: state };
    },
  );

  typed.patch(
    "/api/queue/rooms/:roomId",
    {
      preHandler: requireCapability(CAPABILITIES.QUEUE_ADMIN),
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
      schema: {
        params: roomIdParam,
        body: updateRoomBody,
        summary: "Update a judging room",
        description:
          "Updates the room's name, optional location, or legacy status field. The numeric room id remains unchanged.",
      },
    },
    async (req) => {
      const fields = req.body;
      const userId = actor(req.userId);
      return withTransaction(async (client) => {
        const existing = (
          await client.query(
            `SELECT * FROM rooms WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
            [req.params.roomId],
          )
        ).rows[0];
        if (!existing) throw new NotFoundError("Room not found");
        await assertFixtureQueueScope(client, userId, "room", req.params.roomId);
        const { rows } = await client.query(
          `UPDATE rooms SET name = $1, location = $2, status = $3 WHERE id = $4 RETURNING *`,
          [
            fields.name ?? existing.name,
            fields.location === undefined ? existing.location : fields.location,
            fields.status ?? existing.status,
            req.params.roomId,
          ],
        );
        await audit(client, {
          actorId: userId,
          entityType: "room",
          entityId: req.params.roomId,
          action: "update",
          before: { name: existing.name, location: existing.location, status: existing.status },
          after: { name: rows[0].name, location: rows[0].location, status: rows[0].status },
          ...auditRequest(req),
        });
        return rows[0];
      });
    },
  );

  // H29/H46: remove unused venue rooms without erasing judging history.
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
        const { rows: servingSnapshot } = await client.query<{ queue_group_id: number }>(
          `SELECT queue_group_id FROM room_queue_groups WHERE room_id = $1`,
          [roomId],
        );
        if (servingSnapshot.length) {
          await client.query(
            `SELECT id FROM queue_groups WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
            [servingSnapshot.map((row) => row.queue_group_id)],
          );
        }
        const room = (
          await client.query(
            `SELECT * FROM rooms WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
            [roomId],
          )
        ).rows[0];
        if (!room) throw new NotFoundError("Room not found", { roomId });
        await assertFixtureQueueScope(client, userId, "room", roomId);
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
          before: { room, enterprise, queueGroup: serving },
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

  // ── room -> queue_group assignment (H46) ───────────────────────────────
  // A room serves one enterprise's queue group; which challenges that group
  // covers is the enterprise's business, not the room's. Assignable by a
  // global queue/sponsor admin or by a rep of the group's own enterprise.
  typed.get(
    "/api/queue/groups",
    {
      config: { routeAccessPolicy: { kind: "authenticated" } },
      schema: {
        summary: "List manageable judging queues",
        description:
          "Every judging queue the caller may manage, with the owning enterprise's name and branding, the challenges feeding it, the rooms serving it, its merged judging form, and whether judging has already started for it. The list is the caller's own scope: global queue/sponsor administrators see every queue on the platform, a sponsor representative sees only their own enterprises', and anyone else sees none. Backs both the room-assignment picker and the all-queues management view.",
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

  // ── room -> enterprise pool assignment (H46) ────────────────────────────
  // A room belongs to an enterprise's room pool; which of that enterprise's
  // queues (if it runs more than one) the room actually serves is a separate,
  // queue-scoped decision made from that queue's own page (Judging queues ->
  // a queue -> Rooms), reachable by admins and the enterprise's own reps.
  // Global-admin only: assigning a room to a company is a venue-planning
  // call, not a judging-configuration one.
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
      await emitQueueTopologyChanged(result.beforeTopology, result.afterTopology);
      // The room's callable set may have just changed; fill its waiting area
      // from the group it now serves rather than waiting for the next tick.
      if (result.queueGroupId != null) await scheduleTopUp(roomId);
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
      const result = await withTransaction(async (client) => {
        const { rows: servingSnapshot } = await client.query<{ queue_group_id: number }>(
          `SELECT queue_group_id FROM room_queue_groups WHERE room_id = $1`,
          [roomId],
        );
        const groupIdsToLock = [
          ...new Set(servingSnapshot.map((row) => Number(row.queue_group_id))),
        ]
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
        if (groupIdsToLock.length) {
          await client.query(
            `SELECT id FROM queue_groups WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
            [groupIdsToLock],
          );
        }
        const room = (
          await client.query(
            `SELECT id FROM rooms WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
            [roomId],
          )
        ).rows[0];
        if (!room) throw new NotFoundError("Room not found", { roomId });
        await assertFixtureQueueScope(client, userId, "room", roomId);
        const beforePool = (
          await client.query(`SELECT * FROM room_enterprises WHERE room_id = $1 FOR UPDATE`, [
            roomId,
          ])
        ).rows[0];
        const beforeServing = (
          await client.query(`SELECT * FROM room_queue_groups WHERE room_id = $1 FOR UPDATE`, [
            roomId,
          ])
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
          ...auditRequest(req),
        });
        if (beforeServing) {
          await audit(client, {
            actorId: userId,
            entityType: "room",
            entityId: roomId,
            action: "remove_queue_group",
            before: beforeServing,
            ...auditRequest(req),
          });
        }
        const afterTopology = {
          queueGroupIds: [],
          challengeIds: [],
        } satisfies QueueTopologySnapshot;
        return { beforeTopology, afterTopology };
      });
      await emitQueueTopologyChanged(result.beforeTopology, result.afterTopology);
      return { ok: true };
    },
  );

  // ── room_queue_state settings ────────────────────────────────────────────
  typed.patch(
    "/api/queue/rooms/:roomId/state",
    {
      preHandler: requireCapability(CAPABILITIES.QUEUE_ADMIN),
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
      schema: {
        params: roomIdParam,
        body: roomQueueStateBody,
        summary: "Update room waiting quota",
        description:
          "Sets how many called teams this room holds in its waiting area. Judging pace is the track target, set on the track (H29/H53).",
      },
    },
    async (req) => {
      const userId = actor(req.userId);
      return withTransaction(async (client) => {
        const room = (
          await client.query(
            `SELECT id FROM rooms WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
            [req.params.roomId],
          )
        ).rows[0];
        if (!room) throw new NotFoundError("Room not found");
        await assertFixtureQueueScope(client, userId, "room", req.params.roomId);
        const existing = (
          await client.query(`SELECT * FROM room_queue_state WHERE room_id = $1 FOR UPDATE`, [
            req.params.roomId,
          ])
        ).rows[0];
        if (!existing) throw new NotFoundError("Room not found");
        const { rows } = await client.query(
          `UPDATE room_queue_state
              SET max_in_waiting_area = $1
            WHERE room_id = $2
            RETURNING *`,
          [req.body.maxInWaitingArea ?? existing.max_in_waiting_area, req.params.roomId],
        );
        await audit(client, {
          actorId: userId,
          entityType: "room",
          entityId: req.params.roomId,
          action: "queue_state",
          before: existing,
          after: rows[0],
          source: "admin",
        });
        return rows[0];
      });
    },
  );

  // ── H35: pause / resume ──────────────────────────────────────────────────
  typed.post(
    "/api/queue/rooms/:roomId/pause",
    {
      preHandler: [
        requireRoomJudgeOrCapability(CAPABILITIES.QUEUE_OPERATE, CAPABILITIES.JUDGE_PANEL),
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
          "Called teams go back to the top of their challenge queue in arrival order without a no-show penalty; teams already in the room or presenting finish normally, and call-next skips the room until it resumes. Repeating it on a paused room is a no-op (H35).",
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
        requireRoomJudgeOrCapability(CAPABILITIES.QUEUE_OPERATE, CAPABILITIES.JUDGE_PANEL),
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
          "Reopens a paused room and refills its waiting area immediately instead of waiting for the next pump tick (H35).",
        params: roomIdParam,
      },
    },
    async (req) => {
      const userId = actor(req.userId);
      await resumeRoom(req.params.roomId, userId);
      // H35: a resumed room fills back to capacity immediately, not on the tick.
      await scheduleTopUp(req.params.roomId);
      return { roomId: req.params.roomId, isPaused: false };
    },
  );

  // ── queue_settings singleton ──────────────────────────────────────────────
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
          "The singleton judging configuration: window, handoff buffer, pre-call ETA and called-too-long threshold.",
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
          "Judging window, handoff buffer, pre-call ETA, requeue prompt default and the called-too-long threshold. Fields left out keep their value. Audited, and the queue Live Activity is resynced (H38, H53).",
        body: queueSettingsBody,
      },
    },
    async (req) => {
      // H53: judging timings (window, pre-call ETA, called-too-long) are event
      // configuration; the audit row commits with the update.
      const row = await withTransaction(async (client) => {
        const existing = (
          await client.query(`SELECT * FROM queue_settings WHERE id = 1 FOR UPDATE`)
        ).rows[0];
        const windowStart =
          req.body.scheduleStartAt === undefined
            ? existing.schedule_start_at
            : req.body.scheduleStartAt;
        const windowEnd =
          req.body.scheduleEndAt === undefined ? existing.schedule_end_at : req.body.scheduleEndAt;
        if (windowStart && windowEnd && windowEnd <= windowStart) {
          throw new BadRequestError("The judging window must end after it starts");
        }
        const { rows } = await client.query(
          `UPDATE queue_settings
              SET handoff_buffer_minutes = $1, schedule_start_at = $2, schedule_end_at = $3,
                  pre_call_notification_eta_minutes = $4, requeue_prompt_default = $5,
                  called_too_long_threshold_minutes = $6
            WHERE id = 1
            RETURNING *`,
          [
            req.body.handoffBufferMinutes ?? existing.handoff_buffer_minutes,
            windowStart,
            windowEnd,
            req.body.preCallNotificationEtaMinutes ?? existing.pre_call_notification_eta_minutes,
            req.body.requeuePromptDefault ?? existing.requeue_prompt_default,
            req.body.calledTooLongThresholdMinutes ?? existing.called_too_long_threshold_minutes,
          ],
        );
        await audit(client, {
          actorId: actor(req.userId),
          entityType: "queue_settings",
          entityId: 1,
          action: "update",
          before: existing,
          after: rows[0],
        });
        return rows[0];
      });
      // #966 (H38): the judging window gates the queue Live Activity.
      await requestLiveActivitySync();
      return row;
    },
  );

  // ── enqueue all repos of a challenge ─────────────────────────────────────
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
