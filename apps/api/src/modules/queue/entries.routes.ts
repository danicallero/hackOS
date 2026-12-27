import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { pool } from "../../db/pool.js";
import { requireCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { actor } from "./actor.js";
import { requireEntryJudgeOrCapability } from "./contextual-access.js";
import { scheduleTopUp } from "./pump.js";
import { entryHistory } from "./reads.js";
import {
  callNextBody,
  entryIdParam,
  manualCallBody,
  moveToPositionBody,
  reasonBody,
  requeueBody,
  requiredReasonBody,
  roomIdParam,
} from "./schemas.js";
import {
  bringIn,
  callNextForRoom,
  cancelEntry,
  completePresentation,
  disqualify,
  manualCall,
  markNoShow,
  moveToPosition,
  moveToTop,
  notifyEnter,
  reEnter,
  remindWaitingRoom,
  requeue,
  sendBackToWaiting,
  setPresentationPaused,
  skipToEnd,
  startPresentation,
} from "./service.js";
import type { QueueEntryRow } from "./types.js";

/**
 * H29, H30, H35: tops up the freed room without waiting for the pump. The room is read
 * before the transition because requeue/no-show null the entry's assigned_room_id; the
 * later value covers manual-call from `waiting`.
 */
async function transitionAndTopUp(
  entryId: number,
  run: () => Promise<QueueEntryRow>,
): Promise<QueueEntryRow> {
  // The route's contextual guard and `run` (under the entry lock) enforce the fixture
  // boundary.
  const { rows } = await pool.query(`SELECT assigned_room_id FROM queue_entries WHERE id = $1`, [
    entryId,
  ]);
  const roomBefore = (rows[0]?.assigned_room_id as number | null) ?? null;
  const entry = await run();
  const roomId = roomBefore ?? entry.assigned_room_id;
  if (roomId != null) await scheduleTopUp(roomId);
  return entry;
}

async function moveToTopAndTopUp(run: () => Promise<QueueEntryRow>): Promise<QueueEntryRow> {
  const entry = await run();
  // H46
  const { rows } = await pool.query(
    `SELECT rm.id AS room_id
       FROM queue_group_challenges self
       JOIN rooms rm ON rm.queue_group_id = self.queue_group_id
      WHERE self.challenge_id = $1
      ORDER BY rm.id ASC`,
    [entry.challenge_id],
  );
  await Promise.all(rows.map((row: { room_id: number }) => scheduleTopUp(row.room_id)));
  return entry;
}

/** H29-H35, H37 */
export function registerEntriesRoutes(app: FastifyInstance): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  const operate = requireCapability(CAPABILITIES.QUEUE_OPERATE);
  const judgeOrOperate = requireEntryJudgeOrCapability(
    CAPABILITIES.JUDGE_PANEL,
    CAPABILITIES.QUEUE_OPERATE,
  );
  const judge = requireEntryJudgeOrCapability(CAPABILITIES.JUDGE_PANEL);

  // H29, H30
  typed.post(
    "/api/queue/rooms/:roomId/call-next",
    {
      preHandler: [operate, idempotencyGuard],
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_OPERATE } },
      schema: {
        params: roomIdParam,
        body: callNextBody,
        summary: "Call the next available team",
        description:
          "Calls the waiting team with the lowest queue position, whatever its earlier no-shows, skipping ineligible projects and teams whose members are already called, in a room or presenting in any room, including the destination, and teams resting after a presentation. Skipped teams keep their position. Force bypasses waiting-area capacity only.",
      },
    },
    async (req) => {
      const entry = await callNextForRoom(actor(req.userId), req.params.roomId, {
        force: req.body.force,
      });
      return { called: entry !== null, entry };
    },
  );

  // H31
  typed.post(
    "/api/queue/entries/:entryId/notify-enter",
    {
      preHandler: [judgeOrOperate, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-operate",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Tell a team to enter",
        description:
          "Notification only (H31): pings the team that it can come in. The entry keeps its status; replays with the same idempotency key return the original result.",
        params: entryIdParam,
      },
    },
    async (req) => notifyEnter(req.params.entryId, actor(req.userId)),
  );

  // H29
  typed.post(
    "/api/queue/entries/:entryId/remind-waiting",
    {
      preHandler: [judgeOrOperate, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-operate",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Remind a called team",
        description:
          "Notification only (H29): asks a called team to come back to the waiting room. The entry keeps its status.",
        params: entryIdParam,
      },
    },
    async (req) => remindWaitingRoom(req.params.entryId, actor(req.userId)),
  );

  // H32
  typed.post(
    "/api/queue/entries/:entryId/bring-in",
    {
      preHandler: [judge, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Bring a called team into the room",
        description:
          "Moves a called team to `in_room` without starting the presentation clock (H32). Freed waiting-area slots are refilled right after.",
        params: entryIdParam,
      },
    },
    async (req) =>
      transitionAndTopUp(req.params.entryId, () => bringIn(req.params.entryId, actor(req.userId))),
  );

  typed.post(
    "/api/queue/entries/:entryId/start",
    {
      preHandler: [judge, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Start the presentation",
        description:
          "Moves the team to `presenting` and starts the authoritative presentation clock (H32).",
        params: entryIdParam,
      },
    },
    async (req) => startPresentation(req.params.entryId, actor(req.userId)),
  );

  // #926
  for (const [action, paused] of [
    ["pause-timer", true],
    ["resume-timer", false],
  ] as const) {
    typed.post(
      `/api/queue/entries/:entryId/${action}`,
      {
        preHandler: [judge, idempotencyGuard],
        config: {
          routeAccessPolicy: {
            kind: "contextual",
            policy: "queue-entry-judge",
            resource: { source: "params", field: "entryId" },
          },
        },
        schema: {
          params: entryIdParam,
          summary: paused ? "Pause presentation timer" : "Resume presentation timer",
          description:
            "Updates the authoritative presentation clock without changing queue status or room pause. Requires an active presentation; retries with the same idempotency key replay the original result.",
        },
      },
      async (req) => setPresentationPaused(req.params.entryId, actor(req.userId), paused),
    );
  }

  typed.post(
    "/api/queue/entries/:entryId/complete",
    {
      preHandler: [judge, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Complete the presentation",
        description:
          "Closes the presentation, also when its clock was never started, and frees the room, which is refilled right after (H32). Judges can keep filling in their sheets (H36).",
        params: entryIdParam,
      },
    },
    async (req) =>
      transitionAndTopUp(req.params.entryId, () =>
        completePresentation(req.params.entryId, actor(req.userId)),
      ),
  );

  // H33, #59: re-queueing a team that already reached the room is a judging decision, so
  // QUEUE_OPERATE alone is not enough.
  typed.post(
    "/api/queue/entries/:entryId/send-back",
    {
      preHandler: [judge, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-judge",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Send a team back to called",
        description:
          "Returns an `in_room` or `presenting` team to `called`, last at the door but still ahead of every waiting team, and resets its clock (H33). Judging decision: needs the judge view, not queue operation alone.",
        params: entryIdParam,
        body: reasonBody,
      },
    },
    async (req) =>
      transitionAndTopUp(req.params.entryId, () =>
        sendBackToWaiting(req.params.entryId, actor(req.userId), req.body.reason),
      ),
  );

  // H33
  typed.post(
    "/api/queue/entries/:entryId/requeue",
    {
      preHandler: [judgeOrOperate, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-operate",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Requeue a called team",
        description:
          "Moves a `called` team back to `waiting` at the top or bottom of its queue, with an optional reason (H33).",
        params: entryIdParam,
        body: requeueBody,
      },
    },
    async (req) =>
      transitionAndTopUp(req.params.entryId, () =>
        requeue(req.params.entryId, actor(req.userId), req.body.position, req.body.reason),
      ),
  );

  // H33
  typed.post(
    "/api/queue/entries/:entryId/re-enter",
    {
      preHandler: [operate, idempotencyGuard],
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_OPERATE } },
      schema: {
        summary: "Re-enter a team from a terminal state",
        description:
          "Puts a team that is `completed`, `cancelled` or `disqualified` back in `waiting` at the top or bottom. Manual and audited; the reason is required (H33).",
        params: entryIdParam,
        body: requeueBody.extend(requiredReasonBody.shape),
      },
    },
    async (req) =>
      reEnter(req.params.entryId, actor(req.userId), req.body.position, req.body.reason),
  );

  // H34
  typed.post(
    "/api/queue/entries/:entryId/no-show",
    {
      preHandler: [judgeOrOperate, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-operate",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Mark a team as no-show",
        description:
          "Human no-show decision for a `called` or `in_room` team, available to judges and operators (H34): the team goes to the bottom of the queue and its call count rises; it is never eliminated automatically.",
        params: entryIdParam,
        body: reasonBody,
      },
    },
    async (req) =>
      transitionAndTopUp(req.params.entryId, () =>
        markNoShow(req.params.entryId, actor(req.userId), req.body.reason),
      ),
  );

  // H37: "adding" only moves the existing entry.
  typed.post(
    "/api/queue/entries/:entryId/move-top",
    {
      preHandler: [judgeOrOperate, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-operate",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Move a team to the top of the queue",
        description:
          "Sends a searched team to the top of its challenge queue, releasing it from `called` if needed. Only moves the existing entry; no second entry is created (H37).",
        params: entryIdParam,
        body: reasonBody,
      },
    },
    async (req) =>
      moveToTopAndTopUp(() => moveToTop(req.params.entryId, actor(req.userId), req.body.reason)),
  );

  typed.post(
    "/api/queue/entries/:entryId/move-to",
    {
      preHandler: [judgeOrOperate, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-operate",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        params: entryIdParam,
        body: moveToPositionBody,
        summary: "Move a team to a place in its queue",
        description:
          "Puts the team at the given position of its queue, the same number every surface shows: 1 is the next team to enter, so the `called` teams come first (H29). Values that fall among the called teams land on the first place behind them (`firstWaitingPosition` of the queue reads) and values past the end on the last one, rather than being rejected. A team queued for several challenges of a shared queue moves as one. The team returns to `waiting` and leaves any waiting area it was called into.",
      },
    },
    async (req) =>
      transitionAndTopUp(req.params.entryId, () =>
        moveToPosition(req.params.entryId, actor(req.userId), req.body.position, req.body.reason),
      ),
  );

  // plan/07 §4: not a no-show, so `call_count` stays.
  typed.post(
    "/api/queue/entries/:entryId/skip",
    {
      preHandler: [judgeOrOperate, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-operate",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Send a team to the end of the queue",
        description:
          "Voluntary skip: the team goes to the end of its queue without counting as a no-show (plan/07 section 4).",
        params: entryIdParam,
        body: reasonBody,
      },
    },
    async (req) =>
      transitionAndTopUp(req.params.entryId, () =>
        skipToEnd(req.params.entryId, actor(req.userId), req.body.reason),
      ),
  );

  // H34
  typed.post(
    "/api/queue/entries/:entryId/disqualify",
    {
      preHandler: [requireCapability(CAPABILITIES.QUEUE_ADMIN), idempotencyGuard],
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
      schema: {
        summary: "Disqualify a team",
        description:
          "Manual disqualification after repeated no-shows. Needs queue admin, a reason, and is audited (H34).",
        params: entryIdParam,
        body: requiredReasonBody,
      },
    },
    async (req) =>
      transitionAndTopUp(req.params.entryId, () =>
        disqualify(req.params.entryId, actor(req.userId), req.body.reason),
      ),
  );

  typed.post(
    "/api/queue/entries/:entryId/cancel",
    {
      preHandler: [requireCapability(CAPABILITIES.QUEUE_ADMIN), idempotencyGuard],
      config: { routeAccessPolicy: { kind: "capability", capability: CAPABILITIES.QUEUE_ADMIN } },
      schema: {
        summary: "Cancel a queue entry",
        description: "Cancels the entry. Needs queue admin; the reason is optional.",
        params: entryIdParam,
        body: reasonBody,
      },
    },
    async (req) =>
      transitionAndTopUp(req.params.entryId, () =>
        cancelEntry(req.params.entryId, actor(req.userId), req.body.reason),
      ),
  );

  // H37
  typed.post(
    "/api/queue/entries/:entryId/manual-call",
    {
      preHandler: [judgeOrOperate, idempotencyGuard],
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-operate",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Call any team manually",
        description:
          "Calls any team to `called` or `in_room` regardless of its position (H37). A `completed` team can be called back to `called` only: it keeps its evaluation and its presentation clock starts again (H33). Fails when the room already has an active team or a team member is busy in another room (H30). A waiting or completed team that is resting answers 409 `team_resting`, with who rests and the minutes left, when `restConfirmed` is false; true calls it anyway. Without the field the call goes through.",
        params: entryIdParam,
        body: manualCallBody,
      },
    },
    async (req) =>
      transitionAndTopUp(req.params.entryId, () =>
        manualCall(
          req.params.entryId,
          actor(req.userId),
          req.body.targetStatus,
          req.body.roomId,
          req.body.reason,
          req.body.restConfirmed,
        ),
      ),
  );

  // H34
  typed.get(
    "/api/queue/entries/:entryId/history",
    {
      preHandler: judgeOrOperate,
      config: {
        routeAccessPolicy: {
          kind: "contextual",
          policy: "queue-entry-operate",
          resource: { source: "params", field: "entryId" },
        },
      },
      schema: {
        summary: "Entry history",
        description:
          "Requeue, no-show and other transitions of one entry, from the queue history (H34).",
        params: entryIdParam,
      },
    },
    async (req) => entryHistory(req.params.entryId, actor(req.userId)),
  );
}
