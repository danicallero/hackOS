import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { LocalizedRoom } from "@hackos/shared/localized-text";
import type { PoolClient } from "pg";

import { pool, withTransaction } from "../../db/pool.js";

import { afterCommit } from "../../lib/after-commit.js";

import { audit } from "../../lib/audit.js";

import { isUniqueViolation } from "../../lib/db-errors.js";
import { broadcast } from "../../lib/sse.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";

import { notifyMany, QUEUE_STAFF_CATEGORY } from "../notifications/service.js";

import { broadcastQueueEventWithMarker, queueFixtureMarker } from "./broadcast.js";

import { lockQueueGroupForEntry } from "./evaluation-lock.js";

import { assertQueueRoomScope } from "./fixture-scope.js";

import { roomChallengeIds } from "./groups.js";

import { findBusyMemberEntry, isRepoIneligibleForJudging } from "./guard.js";

import { writeQueueHistory } from "./history.js";
import {
  assertEntryCanMove,
  assertEntryFixtureScope,
  assertFrom,
  clearWaitingSiblingPrecall,
  lockEntry,
  signalChallengeQueueChanged,
  transitionEntry,
} from "./internal.js";
import {
  type ChallengeTitle,
  challengeNameFor,
  type NotifiedPerson,
  prepareTeamCalled,
  repoMemberIds,
  roomFor,
} from "./notify.js";
import { placeEntry, placeEntryBehindHead, type RequeuePosition } from "./ordering.js";
import { CLOSE_PRESENTATION_PAUSE_SQL } from "./presentation-clock.js";
import { roomPace } from "./reads.js";
import { notRestingSql } from "./rest.js";
import { lockRoom } from "./room-lock.js";
import type { QueueEntryRow } from "./types.js";
import { DEFAULT_WAITING_CAPACITY, QUEUE_WAITING_CAPACITY_SQL } from "./waiting-capacity.js";

// H29, H30

async function lockRoomForCall(client: PoolClient, roomId: number) {
  // Queue-group lock before the room lock, the order room assignment uses.
  const { rows: serving } = await client.query<{ id: number; max_in_waiting_area: number }>(
    `SELECT qg.id, ${QUEUE_WAITING_CAPACITY_SQL} AS max_in_waiting_area
       FROM queue_groups qg
      WHERE qg.id = (SELECT queue_group_id FROM rooms WHERE id = $1)
      FOR SHARE`,
    [roomId],
  );
  const room = await lockRoom(client, roomId);
  if (room.queue_group_id !== (serving[0]?.id ?? null)) {
    throw new ConflictError("The room now serves another queue", { roomId });
  }
  return {
    ...room,
    max_in_waiting_area:
      room.max_in_waiting_area ?? serving[0]?.max_in_waiting_area ?? DEFAULT_WAITING_CAPACITY,
  };
}

async function callFixtureMarker(
  client: PoolClient,
  actorId: number | null,
  roomId: number,
): Promise<boolean> {
  if (actorId != null) return assertQueueRoomScope(client, actorId, roomId);
  // The pump has no user marker; a mixed or markerless graph fails closed.
  const roomMarker = await queueFixtureMarker(client, "room", roomId);
  if (roomMarker === null) {
    throw new ConflictError("Queue fixture markers must match", {
      code: "review_fixture_scope",
      resource: "room",
      resourceId: roomId,
    });
  }
  return roomMarker;
}

/** An automatic call is silently skipped where a manual one throws. */
async function roomMayCall(
  client: PoolClient,
  room: { id: number; is_paused: boolean; max_in_waiting_area: number },
  fixtureMarker: boolean,
  opts: { force?: boolean; automatic?: boolean },
): Promise<boolean> {
  if (opts.automatic) {
    const { rows: settingsRows } = await client.query(
      `SELECT (schedule_start_at IS NULL OR schedule_start_at <= now())
              AND (schedule_end_at IS NULL OR schedule_end_at > now()) AS window_open
         FROM queue_settings WHERE event_key = current_edition()`,
    );
    // H29, H35, #544: re-checked under the room lock against a racing pause or window
    // close.
    if (room.is_paused || !settingsRows[0]?.window_open) return false;
  } else if (room.is_paused) {
    throw new ConflictError("Room is paused", { roomId: room.id });
  }
  if (opts.force) return true;
  const { rows: countRows } = await client.query(
    `SELECT count(*)::int AS n
       FROM queue_entries qe
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
      WHERE qe.assigned_room_id = $1 AND qe.status = 'called'`,
    [room.id, fixtureMarker],
  );
  if (countRows[0].n >= room.max_in_waiting_area) {
    throw new ConflictError("Waiting area is full", {
      roomId: room.id,
      maxInWaitingArea: room.max_in_waiting_area,
    });
  }
  return true;
}

/**
 * H29, H38: in the order of the shown position (positions.ts), so a team is never passed by a
 * higher number unless it cannot be called (H30). A no-show already lost its place when it was
 * sent to the end (H34).
 *
 * plan/07 §2: waits for the queue's waiting rows, in id order like `lockEntry`, instead of skipping
 * locked ones: a transition elsewhere holds all of them, and skipping would report an empty queue.
 * The candidates are read afterwards so they include what that transition committed.
 *
 * H46 "call once": a repo already called, in a room or judged for another challenge of the
 * group is not a candidate.
 */
async function selectCallCandidates(
  client: PoolClient,
  challengeIds: number[],
  fixtureMarker: boolean,
): Promise<QueueEntryRow[]> {
  await client.query(
    `SELECT id FROM queue_entries
      WHERE challenge_id = ANY($1) AND status = 'waiting'
      ORDER BY id
      FOR UPDATE`,
    [challengeIds],
  );
  const { rows } = await client.query(
    `SELECT qe.* FROM queue_entries qe
      JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
      JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
      WHERE qe.challenge_id = ANY($1) AND qe.status = 'waiting'
        AND ${notRestingSql("qe.repo_id")}
        AND NOT EXISTS (
          SELECT 1
            FROM queue_entries sib
            JOIN challenges sib_c ON sib_c.id = sib.challenge_id
                                  AND sib_c.is_test_account = $2
            JOIN repos sib_r ON sib_r.id = sib.repo_id
                             AND sib_r.is_test_account = $2
           WHERE sib.repo_id = qe.repo_id
             AND sib.challenge_id = ANY($1)
             AND sib.id <> qe.id
             AND sib.status IN ('called', 'in_room', 'presenting', 'completed')
        )
      ORDER BY qe.position ASC NULLS LAST, qe.id ASC
      LIMIT 50`,
    [challengeIds, fixtureMarker],
  );
  return rows as QueueEntryRow[];
}

/** H30, H38: null when the team cannot be called or stopped waiting. */
async function claimCandidate(
  client: PoolClient,
  candidate: QueueEntryRow,
  roomId: number,
  fixtureMarker: boolean,
): Promise<QueueEntryRow | null> {
  if (await isRepoIneligibleForJudging(client, candidate.repo_id)) return null;
  if (
    await findBusyMemberEntry(client, candidate.repo_id, {
      excludeEntryId: candidate.id,
      fixtureMarker,
    })
  )
    return null;
  try {
    // The rest again, after the occupancy check: a presentation can finish since the candidates
    // were read.
    const res = await client.query<QueueEntryRow>(
      `UPDATE queue_entries
         SET status = 'called', assigned_room_id = $1, called_at = now(), precalled_at = NULL
       WHERE id = $2 AND status = 'waiting' AND ${notRestingSql("repo_id")}
       RETURNING *`,
      [roomId, candidate.id],
    );
    return res.rows[0] ?? null;
  } catch (err) {
    // H30, GH-525: one_active_entry_per_repo is the structural guarantee behind the guard.
    if (isUniqueViolation(err)) return null;
    throw err;
  }
}

/**
 * null passes over the candidate, which keeps its position. Rolling back to the savepoint also
 * releases its H30 advisory locks: two queues that share teams in a different order would
 * deadlock if each kept the locks of the teams it passed over.
 */
async function callCandidate(
  client: PoolClient,
  candidate: QueueEntryRow,
  roomId: number,
  fixtureMarker: boolean,
): Promise<QueueEntryRow | null> {
  await client.query(`SAVEPOINT call_next_candidate`);
  const called = await claimCandidate(client, candidate, roomId, fixtureMarker);
  if (!called) await client.query(`ROLLBACK TO SAVEPOINT call_next_candidate`);
  await client.query(`RELEASE SAVEPOINT call_next_candidate`);
  return called;
}

/**
 * Skips repos blocked by H30 or resting without losing their position. null when the room is at
 * capacity (unless `force`) or nobody is eligible.
 */
export async function callNextForRoom(
  actorId: number | null,
  roomId: number,
  opts: { force?: boolean; automatic?: boolean } = {},
): Promise<QueueEntryRow | null> {
  let publishCalled: (() => Promise<void>) | null = null;
  const entry = await withTransaction(async (client): Promise<QueueEntryRow | null> => {
    const room = await lockRoomForCall(client, roomId);
    const fixtureMarker = await callFixtureMarker(client, actorId, roomId);
    if (!(await roomMayCall(client, room, fixtureMarker, opts))) return null;

    // H46: every challenge of the served queue group.
    const challengeIds = await roomChallengeIds(client, roomId, fixtureMarker);
    if (challengeIds.length === 0) return null;

    // H46 "call once": `candidates` is in queue order, so a repo's first row is the only
    // callable one.
    const seenRepoIds = new Set<number>();
    for (const candidate of await selectCallCandidates(client, challengeIds, fixtureMarker)) {
      if (seenRepoIds.has(candidate.repo_id)) continue;
      seenRepoIds.add(candidate.repo_id);
      const called = await callCandidate(client, candidate, roomId, fixtureMarker);
      if (!called) continue;
      await clearWaitingSiblingPrecall(client, candidate);
      await writeQueueHistory(client, {
        entryId: called.id,
        actorId,
        previousStatus: "waiting",
        newStatus: "called",
        action: "call_next",
        metadata: { roomId, forced: Boolean(opts.force) },
      });
      publishCalled = await prepareTeamCalled(client, {
        entryId: called.id,
        challengeId: called.challenge_id,
        repoId: called.repo_id,
        roomId,
        room,
        fixtureMarker,
      });
      return called;
    }
    return null;
  });
  if (entry) {
    // Published after commit, off the response path.
    const publish = publishCalled as (() => Promise<void>) | null;
    if (publish) await afterCommit(`call_next ${entry.id} publish`, publish);
    await signalChallengeQueueChanged(entry);
  }
  return entry;
}

// H31

export async function notifyEnter(entryId: number, actorId: number): Promise<QueueEntryRow> {
  const { entry, memberIds, eventPayload, fixtureMarker } = await withTransaction(
    async (client) => {
      const entry = await lockEntry(client, entryId);
      const fixtureMarker = await assertEntryFixtureScope(client, actorId, entryId);
      assertFrom(entry, ["called"], "notify_enter");
      await writeQueueHistory(client, {
        entryId,
        actorId,
        previousStatus: entry.status,
        newStatus: entry.status,
        action: "notify_enter",
      });

      const memberIds = await repoMemberIds(client, entry.repo_id, fixtureMarker);
      const { rows: ctxRows } = await client.query(
        `SELECT c.title, c.title_i18n, r.name, r.name_i18n, r.location, r.location_i18n,
              (SELECT name FROM repos WHERE id = $3) AS team_name
         FROM challenges c, rooms r
        WHERE c.id = $1 AND r.id = $2`,
        [entry.challenge_id, entry.assigned_room_id, entry.repo_id],
      );
      const challenge: ChallengeTitle | undefined = ctxRows[0];
      const room: LocalizedRoom = {
        name: ctxRows[0]?.name ?? "",
        name_i18n: ctxRows[0]?.name_i18n ?? null,
        location: ctxRows[0]?.location ?? null,
        location_i18n: ctxRows[0]?.location_i18n ?? null,
      };
      const teamName: string = ctxRows[0]?.team_name ?? `#${entry.repo_id}`;

      const { rows: userRows } = await client.query(
        `SELECT id, name, language FROM users
        WHERE id = ANY($1)
          AND account_state = 'active'`,
        [memberIds],
      );
      const people = new Map<number, NotifiedPerson>(
        userRows.map((u: NotifiedPerson & { id: number }) => [u.id, u]),
      );

      // H31
      await notifyMany(
        client,
        memberIds.map((userId) => {
          const person = people.get(userId);
          const local = roomFor(room, person);
          return {
            userId,
            category: "queue",
            payload: {
              entryId,
              challengeId: entry.challenge_id,
              projectId: entry.repo_id,
              type: "notify_enter",
              roomId: entry.assigned_room_id,
              roomName: local.name,
              roomLocation: local.location,
              template: "queue.enter",
              vars: {
                name: person?.name ?? "",
                challengeName: challengeNameFor(challenge, person),
                roomName: local.name,
              },
            },
            fixtureMarker,
          };
        }),
      );
      const { rows: staffRows } = await client.query(
        `SELECT DISTINCT np.user_id, u.language
         FROM notification_preferences np
         JOIN users u ON u.id = np.user_id
        WHERE np.category = $1 AND np.channel = 'push' AND np.enabled = true
          AND u.account_state = 'active'
          AND u.is_test_account = $2`,
        [QUEUE_STAFF_CATEGORY, fixtureMarker],
      );
      await notifyMany(
        client,
        (staffRows as { user_id: number; language: string | null }[]).map((row) => ({
          userId: row.user_id,
          category: QUEUE_STAFF_CATEGORY,
          channels: ["push" as const],
          payload: {
            entryId,
            roomId: entry.assigned_room_id,
            template: "queue.staff.enter",
            vars: {
              teamName,
              challengeName: challengeNameFor(challenge, row),
              roomName: roomFor(room, row).name,
            },
          },
          fixtureMarker,
        })),
      );
      return {
        entry,
        memberIds,
        fixtureMarker,
        eventPayload: {
          ...entry,
          team_name: teamName,
          challenge_name: challenge?.title ?? "",
          room_name: room.name,
          room_name_i18n: room.name_i18n,
          room_location: room.location,
        },
      };
    },
  );

  await afterCommit(`notify_enter ${entry.id} broadcast`, () =>
    Promise.all([
      broadcastQueueEventWithMarker(fixtureMarker, EVENTS.QUEUE_NOTIFY_ENTER, eventPayload),
      ...memberIds.map((userId) =>
        broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.USER_NOTIFICATION, {
          entryId: entry.id,
          type: "notify_enter",
        }),
      ),
    ]),
  );
  return entry;
}

/** H29 */
export async function remindWaitingRoom(entryId: number, actorId: number): Promise<QueueEntryRow> {
  let publish: (() => Promise<void>) | null = null;
  const entry = await withTransaction(async (client) => {
    const entry = await lockEntry(client, entryId);
    const fixtureMarker = await assertEntryFixtureScope(client, actorId, entryId);
    assertFrom(entry, ["called"], "remind_waiting_room");
    if (entry.assigned_room_id == null) {
      throw new ConflictError("Called team has no waiting room", { entryId });
    }

    const { rows: roomRows } = await client.query(
      `SELECT name, name_i18n, location, location_i18n FROM rooms WHERE id = $1`,
      [entry.assigned_room_id],
    );
    const room = roomRows[0] as LocalizedRoom | undefined;
    if (!room)
      throw new NotFoundError("Waiting room not found", { roomId: entry.assigned_room_id });

    await writeQueueHistory(client, {
      entryId,
      actorId,
      previousStatus: entry.status,
      newStatus: entry.status,
      action: "remind_waiting_room",
    });
    publish = await prepareTeamCalled(client, {
      entryId,
      challengeId: entry.challenge_id,
      repoId: entry.repo_id,
      roomId: entry.assigned_room_id,
      room,
      fixtureMarker,
    });
    return entry;
  });
  const after = publish as (() => Promise<void>) | null;
  if (after) await afterCommit(`remind_waiting_room ${entryId} publish`, after);
  return entry;
}

// H32

export async function bringIn(entryId: number, actorId: number): Promise<QueueEntryRow> {
  return transitionEntry(async (client) => {
    const entry = await lockEntry(client, entryId);
    await assertEntryFixtureScope(client, actorId, entryId);
    assertFrom(entry, ["called"], "bring_in");
    if (!entry.assigned_room_id) throw new ConflictError("Entry has no assigned room", { entryId });

    let updated: QueueEntryRow;
    try {
      const res = await client.query(
        `UPDATE queue_entries
            SET status = 'in_room', room_entered_at=now(), precalled_at = NULL
          WHERE id = $1
          RETURNING *`,
        [entryId],
      );
      updated = res.rows[0];
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictError("Room already has an active team", {
          roomId: entry.assigned_room_id,
        });
      }
      throw err;
    }
    await writeQueueHistory(client, {
      entryId,
      actorId,
      previousStatus: "called",
      newStatus: "in_room",
      action: "bring_in",
    });
    return updated;
  });
}

export async function startPresentation(entryId: number, actorId: number): Promise<QueueEntryRow> {
  // #926: computed before any lock. The start never fails on it: without a pace the group's
  // capped target applies.
  const snapshot = (
    await pool.query<{ assigned_room_id: number | null; challenge_id: number; marker: boolean }>(
      `SELECT qe.assigned_room_id, qe.challenge_id, r.is_test_account AS marker
         FROM queue_entries qe JOIN repos r ON r.id = qe.repo_id
        WHERE qe.id = $1`,
      [entryId],
    )
  ).rows[0];
  const pacedSeconds = snapshot?.assigned_room_id
    ? await roomPace(snapshot.assigned_room_id, snapshot.challenge_id, snapshot.marker, entryId)
        .then((pace) => Math.round(pace.effectiveMinutesPerTeam * 60))
        .catch((err) => {
          if (!(err instanceof NotFoundError)) {
            console.error(`[queue] pace for entry ${entryId} unavailable`, err);
          }
          return null;
        })
    : null;
  return transitionEntry(async (client) => {
    const entry = await lockEntry(client, entryId);
    await assertEntryFixtureScope(client, actorId, entryId);
    assertFrom(entry, ["in_room"], "start");
    const totalSeconds =
      pacedSeconds !== null && entry.assigned_room_id === snapshot?.assigned_room_id
        ? pacedSeconds
        : ((
            await client.query<{ seconds: number | null }>(
              `SELECT min(c.target_seconds_per_team)::int AS seconds
                 FROM queue_group_challenges own
                 JOIN queue_group_challenges sibling ON sibling.queue_group_id = own.queue_group_id
                 JOIN challenges c ON c.id = sibling.challenge_id
                WHERE own.challenge_id = $1`,
              [entry.challenge_id],
            )
          ).rows[0]?.seconds ?? null);
    const res = await client.query(
      `UPDATE queue_entries
          SET status = 'presenting', presentation_started_at = now(), precalled_at = NULL,
              presentation_paused_at = NULL, presentation_paused_seconds = 0,
              presentation_total_seconds = $2
        WHERE id = $1
        RETURNING *`,
      [entryId, totalSeconds],
    );
    await writeQueueHistory(client, {
      audit: false,
      entryId,
      actorId,
      previousStatus: "in_room",
      newStatus: "presenting",
      action: "start",
    });
    await audit(client, {
      actorId,
      action: "start",
      entityType: "queue_entry",
      entityId: entryId,
      before: { status: entry.status },
      after: {
        status: "presenting",
        presentationTotalSeconds: res.rows[0].presentation_total_seconds,
      },
    });
    return res.rows[0];
  });
}

/** #926: independent of the H35 room pause; the room stays occupied. */
export async function setPresentationPaused(
  entryId: number,
  actorId: number,
  paused: boolean,
): Promise<QueueEntryRow> {
  return transitionEntry(async (client) => {
    const entry = await lockEntry(client, entryId);
    await assertEntryFixtureScope(client, actorId, entryId);
    assertFrom(entry, ["presenting"], paused ? "pause_timer" : "resume_timer");
    if (Boolean(entry.presentation_paused_at) === paused) {
      throw new ConflictError(
        paused ? "Presentation timer is already paused" : "Presentation timer is already running",
      );
    }
    const { rows } = await client.query(
      paused
        ? `UPDATE queue_entries SET presentation_paused_at = now() WHERE id = $1 RETURNING *`
        : `UPDATE queue_entries
              SET presentation_paused_seconds = presentation_paused_seconds +
                    GREATEST(0, EXTRACT(EPOCH FROM (now() - presentation_paused_at))),
                  presentation_paused_at = NULL
            WHERE id = $1 RETURNING *`,
      [entryId],
    );
    const action = paused ? "pause_timer" : "resume_timer";
    await writeQueueHistory(client, {
      audit: false,
      entryId,
      actorId,
      previousStatus: "presenting",
      newStatus: "presenting",
      action,
    });
    await audit(client, {
      actorId,
      action,
      entityType: "queue_entry",
      entityId: entryId,
      before: { paused: !paused },
      after: { paused },
    });
    return rows[0];
  });
}

export async function completePresentation(
  entryId: number,
  actorId: number,
): Promise<QueueEntryRow> {
  return transitionEntry(async (client) => {
    // Manual completion is an evaluation boundary: group lock before entry lock.
    await lockQueueGroupForEntry(client, entryId);
    const entry = await lockEntry(client, entryId);
    await assertEntryFixtureScope(client, actorId, entryId);
    assertFrom(entry, ["presenting", "in_room"], "complete");
    const res = await client.query(
      `UPDATE queue_entries
          SET status = 'completed', completed_at = now(), precalled_at = NULL,
              ${CLOSE_PRESENTATION_PAUSE_SQL}
        WHERE id = $1
        RETURNING *`,
      [entryId],
    );
    await writeQueueHistory(client, {
      entryId,
      actorId,
      previousStatus: entry.status,
      newStatus: "completed",
      action: "complete",
    });
    return res.rows[0];
  });
}

// H33

/** H33 */
export async function sendBackToWaiting(
  entryId: number,
  actorId: number,
  reason?: string,
): Promise<QueueEntryRow> {
  return transitionEntry(async (client) => {
    const entry = await lockEntry(client, entryId);
    await assertEntryFixtureScope(client, actorId, entryId);
    assertFrom(entry, ["in_room", "presenting"], "send_back_to_waiting");
    const position = await placeEntry(client, entry.challenge_id, entryId, "top");
    const res = await client.query(
      `UPDATE queue_entries
          SET status = 'called', position = $1, called_at = now(), precalled_at = NULL,
              presentation_started_at = NULL, presentation_paused_at = NULL, presentation_paused_seconds = 0, presentation_total_seconds = NULL, room_entered_at = NULL
        WHERE id = $2
        RETURNING *`,
      [position, entryId],
    );
    await writeQueueHistory(client, {
      entryId,
      actorId,
      previousStatus: entry.status,
      newStatus: "called",
      action: "send_back_to_waiting",
      reason,
      metadata: { position: "top" },
    });
    return res.rows[0];
  });
}

/** plan/07 §4 */
export async function requeue(
  entryId: number,
  actorId: number,
  position: RequeuePosition,
  reason?: string,
): Promise<QueueEntryRow> {
  return transitionEntry(async (client) => {
    const entry = await lockEntry(client, entryId);
    const fixtureMarker = await assertEntryFixtureScope(client, actorId, entryId);
    await assertEntryCanMove(client, entry, fixtureMarker);
    assertFrom(entry, ["called"], "requeue");
    // "top" from the waiting room goes behind the head, which takes the freed slot, so the
    // same team is not called straight back.
    const pos =
      position === "top"
        ? await placeEntryBehindHead(client, entry.challenge_id, entryId)
        : await placeEntry(client, entry.challenge_id, entryId, position);
    const res = await client.query(
      `UPDATE queue_entries
          SET status = 'waiting', position = $1, assigned_room_id = NULL, called_at = NULL,
              precalled_at = NULL
        WHERE id = $2
        RETURNING *`,
      [pos, entryId],
    );
    await writeQueueHistory(client, {
      entryId,
      actorId,
      previousStatus: "called",
      newStatus: "waiting",
      action: "requeue",
      reason,
      metadata: { position },
    });
    return res.rows[0];
  });
}
