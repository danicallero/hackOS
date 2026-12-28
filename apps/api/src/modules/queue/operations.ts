import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { LocalizedRoom } from "@hackos/shared/localized-text";
import type { PoolClient } from "pg";

import { withTransaction } from "../../db/pool.js";

import { afterCommit } from "../../lib/after-commit.js";

import { audit } from "../../lib/audit.js";

import { isUniqueViolation } from "../../lib/db-errors.js";

import { ConflictError, NotFoundError } from "../../runtime/errors.js";

import { lockQueueGroupForEntry } from "./evaluation-lock.js";

import { assertQueueRoomScope } from "./fixture-scope.js";

import { findBusyMemberEntry, isRepoIneligibleForJudging } from "./guard.js";

import { writeQueueHistory } from "./history.js";
import {
  assertEntryCanMove,
  assertEntryFixtureScope,
  assertFrom,
  broadcastEntry,
  clearWaitingSiblingPrecall,
  lockEntry,
  signalChallengeQueueChanged,
  transitionEntry,
} from "./internal.js";
import { prepareTeamCalled } from "./notify.js";
import {
  placeEntry,
  placeEntryAtPosition,
  placeEntryBehindHead,
  type RequeuePosition,
} from "./ordering.js";
import { RESET_PRESENTATION_CLOCK_SQL } from "./presentation-clock.js";
import { findTeamRest, type TeamRest } from "./rest.js";
import type { QueueEntryRow } from "./types.js";

const RE_ENTER_FROM = ["completed", "cancelled", "disqualified"];

/** H33 */
export async function reEnter(
  entryId: number,
  actorId: number,
  position: RequeuePosition,
  reason: string,
): Promise<QueueEntryRow> {
  return transitionEntry(async (client) => {
    const entry = await lockEntry(client, entryId);
    await assertEntryFixtureScope(client, actorId, entryId);
    assertFrom(entry, RE_ENTER_FROM, "re_enter");
    const pos = await placeEntry(client, entry.challenge_id, entryId, position);
    const res = await client.query(
      `UPDATE queue_entries
          SET status = 'waiting', position = $1, assigned_room_id = NULL, called_at = NULL,
              precalled_at = NULL, presentation_started_at = NULL, presentation_paused_at = NULL, presentation_paused_seconds = 0, presentation_total_seconds = NULL, room_entered_at = NULL, completed_at = NULL
        WHERE id = $2
        RETURNING *`,
      [pos, entryId],
    );
    const updated = res.rows[0];
    await writeQueueHistory(client, {
      audit: false,
      entryId,
      actorId,
      previousStatus: entry.status,
      newStatus: "waiting",
      action: "re_enter",
      reason,
      metadata: { position },
    });
    await audit(client, {
      actorId,
      entityType: "queue_entry",
      entityId: entryId,
      action: "re_enter",
      before: { status: entry.status },
      after: { status: "waiting", position },
      reason,
    });
    return updated;
  });
}

const NO_SHOW_FROM = ["called", "in_room"];

/** H34: the lost place is the whole penalty; `call_count` informs a manual disqualification. */
export async function markNoShow(
  entryId: number,
  actorId: number,
  reason?: string,
): Promise<QueueEntryRow> {
  return transitionEntry(async (client) => {
    const entry = await lockEntry(client, entryId);
    await assertEntryFixtureScope(client, actorId, entryId);
    assertFrom(entry, NO_SHOW_FROM, "no_show");
    const position = await placeEntry(client, entry.challenge_id, entryId, "bottom");
    const res = await client.query(
      `UPDATE queue_entries
          SET status = 'waiting', position = $1, assigned_room_id = NULL, called_at = NULL,
              precalled_at = NULL, presentation_started_at = NULL, presentation_paused_at = NULL, presentation_paused_seconds = 0, presentation_total_seconds = NULL, room_entered_at = NULL, call_count = call_count + 1
        WHERE id = $2
        RETURNING *`,
      [position, entryId],
    );
    await writeQueueHistory(client, {
      entryId,
      actorId,
      previousStatus: entry.status,
      newStatus: "waiting",
      action: "no_show",
      reason,
      metadata: { position: "bottom", callCount: entry.call_count + 1 },
    });
    return res.rows[0];
  });
}

const MOVE_TO_POSITION_FROM = ["waiting", "called"];

/** H30: `requested` is the number every surface shows (see `placeEntryAtPosition`). */
export async function moveToPosition(
  entryId: number,
  actorId: number,
  requested: number,
  reason?: string,
): Promise<QueueEntryRow> {
  return transitionEntry(async (client) => {
    const entry = await lockEntry(client, entryId);
    const fixtureMarker = await assertEntryFixtureScope(client, actorId, entryId);
    await assertEntryCanMove(client, entry, fixtureMarker);
    assertFrom(entry, MOVE_TO_POSITION_FROM, "move_to_position");
    const position = await placeEntryAtPosition(client, entry.challenge_id, entryId, requested);
    const res = await client.query(
      `UPDATE queue_entries
          SET status = 'waiting', position = $1, assigned_room_id = NULL, called_at = NULL,
              precalled_at = NULL, presentation_started_at = NULL, presentation_paused_at = NULL, presentation_paused_seconds = 0, presentation_total_seconds = NULL, room_entered_at = NULL
        WHERE id = $2
        RETURNING *`,
      [position, entryId],
    );
    await writeQueueHistory(client, {
      entryId,
      actorId,
      previousStatus: entry.status,
      newStatus: "waiting",
      action: "move_to_position",
      reason,
      metadata: { position, requestedPosition: requested },
    });
    return res.rows[0];
  });
}

const SKIP_FROM = ["waiting", "called"];

/** Not a no-show: `call_count` stays. */
export async function skipToEnd(
  entryId: number,
  actorId: number,
  reason?: string,
): Promise<QueueEntryRow> {
  return transitionEntry(async (client) => {
    const entry = await lockEntry(client, entryId);
    const fixtureMarker = await assertEntryFixtureScope(client, actorId, entryId);
    await assertEntryCanMove(client, entry, fixtureMarker);
    assertFrom(entry, SKIP_FROM, "skip");
    const position = await placeEntry(client, entry.challenge_id, entryId, "bottom");
    const res = await client.query(
      `UPDATE queue_entries
          SET status = 'waiting', position = $1, assigned_room_id = NULL, called_at = NULL,
              precalled_at = NULL, presentation_started_at = NULL, presentation_paused_at = NULL, presentation_paused_seconds = 0, presentation_total_seconds = NULL, room_entered_at = NULL
        WHERE id = $2
        RETURNING *`,
      [position, entryId],
    );
    await writeQueueHistory(client, {
      entryId,
      actorId,
      previousStatus: entry.status,
      newStatus: "waiting",
      action: "skip",
      reason,
      metadata: { position: "bottom" },
    });
    return res.rows[0];
  });
}

const MOVE_TOP_FROM = ["waiting", "called"];

/**
 * H37, H58: a team being evaluated, or with a member active in another room, must not be
 * pulled out. Leaving its own waiting room is allowed.
 */
export async function moveToTop(
  entryId: number,
  actorId: number,
  reason?: string,
): Promise<QueueEntryRow> {
  return transitionEntry(async (client) => {
    const entry = await lockEntry(client, entryId);
    const fixtureMarker = await assertEntryFixtureScope(client, actorId, entryId);
    await assertEntryCanMove(client, entry, fixtureMarker);
    assertFrom(entry, MOVE_TOP_FROM, "move_to_top");
    // Behind the head, which takes the freed slot, so the same team is not called straight
    // back.
    const position =
      entry.status === "called"
        ? await placeEntryBehindHead(client, entry.challenge_id, entryId)
        : await placeEntry(client, entry.challenge_id, entryId, "top");
    const res = await client.query(
      `UPDATE queue_entries
          SET status = 'waiting', position = $1, assigned_room_id = NULL, called_at = NULL,
              precalled_at = NULL, presentation_started_at = NULL, presentation_paused_at = NULL, presentation_paused_seconds = 0, presentation_total_seconds = NULL, room_entered_at = NULL
        WHERE id = $2
        RETURNING *`,
      [position, entryId],
    );
    await writeQueueHistory(client, {
      entryId,
      actorId,
      previousStatus: entry.status,
      newStatus: "waiting",
      action: "move_to_top",
      reason,
      metadata: { position: entry.status === "called" ? "behind_head" : "top" },
    });
    return res.rows[0];
  });
}

const DISQUALIFY_FROM = ["waiting", "called", "in_room", "presenting"];
const CANCEL_FROM = ["waiting", "called"];

async function endEntry(
  entryId: number,
  actorId: number,
  action: "disqualify" | "cancel",
  newStatus: "disqualified" | "cancelled",
  from: string[],
  reason: string | undefined,
): Promise<QueueEntryRow> {
  return transitionEntry(async (client) => {
    const entry = await lockEntry(client, entryId);
    await assertEntryFixtureScope(client, actorId, entryId);
    assertFrom(entry, from, action);
    const res = await client.query(
      `UPDATE queue_entries SET status = $2, precalled_at = NULL WHERE id = $1 RETURNING *`,
      [entryId, newStatus],
    );
    await writeQueueHistory(client, {
      audit: false,
      entryId,
      actorId,
      previousStatus: entry.status,
      newStatus,
      action,
      reason,
    });
    await audit(client, {
      actorId,
      entityType: "queue_entry",
      entityId: entryId,
      action,
      before: { status: entry.status },
      after: { status: newStatus },
      reason,
    });
    return res.rows[0];
  });
}

/** H34: terminal, with no automatic way back. */
export function disqualify(
  entryId: number,
  actorId: number,
  reason: string,
): Promise<QueueEntryRow> {
  return endEntry(entryId, actorId, "disqualify", "disqualified", DISQUALIFY_FROM, reason);
}

/** Not one of the H29-H40 actions. */
export function cancelEntry(
  entryId: number,
  actorId: number,
  reason?: string,
): Promise<QueueEntryRow> {
  return endEntry(entryId, actorId, "cancel", "cancelled", CANCEL_FROM, reason);
}

// H37

/**
 * The caller holds the lock of the entry's queue, which every change of the rooms that serve it takes
 * first. Locking the room here, after the entries, could deadlock with a call.
 */
async function targetRoom(
  client: PoolClient,
  entry: QueueEntryRow,
  roomId: number,
): Promise<LocalizedRoom> {
  const { rows } = await client.query<
    LocalizedRoom & { queue_group_id: number | null; entry_group_id: number | null }
  >(
    `SELECT name, name_i18n, location, location_i18n, queue_group_id,
            (SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $2)
              AS entry_group_id
       FROM rooms WHERE id = $1`,
    [roomId, entry.challenge_id],
  );
  if (!rows[0]) throw new NotFoundError("Room not found", { roomId });
  const { queue_group_id: roomGroupId, entry_group_id: entryGroupId, ...room } = rows[0];
  if (entryGroupId === null || roomGroupId !== entryGroupId) {
    throw new ConflictError("Room does not serve this queue", {
      entryId: entry.id,
      roomId,
      queueGroupId: entryGroupId,
    });
  }
  return room;
}

function assertManualCallTransition(
  entry: QueueEntryRow,
  targetStatus: "called" | "in_room",
  roomId: number,
): void {
  const entryId = entry.id;
  if (entry.status === targetStatus) {
    throw new ConflictError(`Entry is already ${targetStatus}`, { entryId });
  }
  if (targetStatus === "called" && !["waiting", "completed"].includes(entry.status)) {
    throw new ConflictError("Only a waiting or evaluated team can be sent to a waiting room", {
      entryId,
    });
  }
  if (targetStatus === "in_room" && !["waiting", "called"].includes(entry.status)) {
    throw new ConflictError("Only a waiting or called team can enter a room", { entryId });
  }
  if (
    targetStatus === "in_room" &&
    entry.status === "called" &&
    entry.assigned_room_id != null &&
    entry.assigned_room_id !== roomId
  ) {
    throw new ConflictError("Entry is assigned to another room", {
      entryId,
      assignedRoomId: entry.assigned_room_id,
      roomId,
    });
  }
}

function teamMemberBusy(entryId: number): ConflictError {
  return new ConflictError("Team has a member busy in another room (H30)", {
    entryId,
    code: ERROR_REASONS.TEAM_MEMBER_BUSY,
  });
}

async function assertTeamCanTakeRoom(
  client: PoolClient,
  entry: QueueEntryRow,
  fixtureMarker: boolean,
): Promise<void> {
  if (await isRepoIneligibleForJudging(client, entry.repo_id)) {
    throw new ConflictError("Project is not eligible for judging", {
      entryId: entry.id,
      repoId: entry.repo_id,
    });
  }
  if (
    await findBusyMemberEntry(client, entry.repo_id, {
      excludeEntryId: entry.id,
      fixtureMarker,
    })
  ) {
    throw teamMemberBusy(entry.id);
  }
}

/** A team already called had its rest decided then. */
async function teamRestOnCall(
  client: PoolClient,
  entry: QueueEntryRow,
  restConfirmed: boolean | undefined,
): Promise<TeamRest | null> {
  if (entry.status === "called") return null;
  const rest = await findTeamRest(client, entry.repo_id);
  if (rest && restConfirmed === false) {
    throw new ConflictError("Team is resting after its last presentation", {
      entryId: entry.id,
      code: ERROR_REASONS.TEAM_RESTING,
      ...rest,
    });
  }
  return rest;
}

/** H33, H37: the evaluation stays on the entry; only the turn starts again. */
async function reopenTurn(client: PoolClient, entry: QueueEntryRow): Promise<void> {
  const position = await placeEntry(client, entry.challenge_id, entry.id, "top");
  await client.query(
    `UPDATE queue_entries
        SET position = $1, called_at = NULL, room_entered_at = NULL, completed_at = NULL,
            presentation_started_at = NULL, ${RESET_PRESENTATION_CLOCK_SQL}
      WHERE id = $2`,
    [position, entry.id],
  );
}

async function placeEntryInRoom(
  client: PoolClient,
  entryId: number,
  roomId: number,
  targetStatus: "called" | "in_room",
): Promise<QueueEntryRow> {
  try {
    const res = await client.query(
      `UPDATE queue_entries
          SET status = $1, assigned_room_id = $2,
              called_at = COALESCE(called_at, now()), precalled_at = NULL
        WHERE id = $3
        RETURNING *`,
      [targetStatus, roomId, entryId],
    );
    return res.rows[0];
  } catch (err) {
    if (isUniqueViolation(err, "one_active_entry_per_repo")) throw teamMemberBusy(entryId);
    if (isUniqueViolation(err)) {
      throw new ConflictError("Room already has an active team", { roomId });
    }
    throw err;
  }
}

export async function manualCall(
  entryId: number,
  actorId: number,
  targetStatus: "called" | "in_room",
  roomId: number,
  reason: string | undefined,
  /** false asks for the rest warning; absent, from a release without it, calls straight away. */
  restConfirmed?: boolean,
): Promise<QueueEntryRow> {
  let publishCalled: (() => Promise<void>) | null = null;
  let scopedMarker: boolean | null = null;
  const result = await withTransaction(async (client) => {
    // Group before entries, as structural queue mutations do, so a merge cannot move the
    // challenge before the target-room check.
    await lockQueueGroupForEntry(client, entryId);
    const entry = await lockEntry(client, entryId);
    const fixtureMarker = await assertEntryFixtureScope(client, actorId, entryId);
    scopedMarker = fixtureMarker;
    await assertQueueRoomScope(client, actorId, roomId);
    const room = await targetRoom(client, entry, roomId);
    assertManualCallTransition(entry, targetStatus, roomId);
    await assertTeamCanTakeRoom(client, entry, fixtureMarker);
    const skippedRest = await teamRestOnCall(client, entry, restConfirmed);
    if (entry.status === "completed") await reopenTurn(client, entry);
    const updated = await placeEntryInRoom(client, entryId, roomId, targetStatus);

    await clearWaitingSiblingPrecall(client, entry);

    await writeQueueHistory(client, {
      audit: false,
      entryId,
      actorId,
      previousStatus: entry.status,
      newStatus: targetStatus,
      action: "manual_call",
      reason,
      metadata: {
        roomId,
        manual: true,
        ...(skippedRest ? { restMinutesSkipped: skippedRest.minutesLeft } : {}),
      },
    });
    await audit(client, {
      actorId,
      entityType: "queue_entry",
      entityId: entryId,
      action: "manual_call",
      before: { status: entry.status },
      after: { status: targetStatus, roomId },
      reason,
    });

    if (targetStatus === "called") {
      publishCalled = await prepareTeamCalled(client, {
        entryId: updated.id,
        challengeId: updated.challenge_id,
        repoId: updated.repo_id,
        roomId,
        room,
        fixtureMarker,
      });
    }
    return updated;
  });
  // docs/product/rules.md invariant 5: a `called` target already broadcasts QUEUE_TEAM_CALLED.
  const publish = publishCalled as (() => Promise<void>) | null;
  if (publish) await afterCommit(`manual_call ${entryId} publish`, publish);
  if (result.status === "called") return signalChallengeQueueChanged(result);
  return broadcastEntry(result, scopedMarker);
}
