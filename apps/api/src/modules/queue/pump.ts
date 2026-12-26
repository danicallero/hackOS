import type { PoolClient } from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import { afterCommit } from "../../lib/after-commit.js";
import { isScopedEditionClosed } from "../../lib/edition.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";
import { queueFixtureMarker } from "./broadcast.js";
import { readQueueEstimates } from "./estimates.js";
import { lockEvaluationEntriesForGroup } from "./evaluation-lock.js";
import { queueGroupFixtureMarkers } from "./fixture-scope.js";
import { findBusyMemberRepoIds } from "./guard.js";
import { prepareTeamPreCalls } from "./notify.js";
import { readPlaces } from "./places.js";
import { announcePlaces } from "./places-reveal.js";
import { queuePositionsSql } from "./positions.js";
import { notRestingSql } from "./rest.js";
import { callNextForRoom } from "./service.js";
import { ROOM_WAITING_CAPACITY_SQL } from "./waiting-capacity.js";

/**
 * plan/07 §5.1, H29, H35, H38. Automatic calls only run inside the judging schedule;
 * manual actions remain available outside it.
 */
const QUEUE_PUMP_QUEUE_NAME = "queue-pump";

/**
 * H29, H30, H35. MUST run after any surrounding transaction commits, because
 * callNextForRoom opens its own.
 */
export async function topUpRoom(roomId: number): Promise<void> {
  const { rows } = await pool.query(
    `SELECT 1
       FROM room_queue_state rqs
       JOIN rooms r ON r.id = rqs.room_id
       JOIN queue_settings qs ON qs.id = 1
      WHERE rqs.room_id = $1
        AND rqs.is_paused = false
        AND (qs.schedule_start_at IS NULL OR qs.schedule_start_at <= now())
        AND (qs.schedule_end_at IS NULL OR qs.schedule_end_at > now())`,
    [roomId],
  );
  if (rows.length === 0) return;
  await fillRoom(roomId);
}

/** The caller has already checked the room is active. */
async function fillRoom(roomId: number): Promise<void> {
  for (let i = 0; i < 50; i++) {
    let entry: Awaited<ReturnType<typeof callNextForRoom>>;
    try {
      entry = await callNextForRoom(null, roomId, { force: false, automatic: true });
    } catch (err) {
      if (err instanceof ConflictError) break;
      // The room can be deleted while a detached refill is starting; nothing is left to fill.
      if (err instanceof NotFoundError) return;
      throw err;
    }
    if (!entry) break;
  }
}

/** H29, H35: detached from the response; the periodic pump is the backstop. */
export function scheduleTopUp(roomId: number): Promise<void> {
  return afterCommit(`topUpRoom(${roomId})`, () => topUpRoom(roomId));
}

/** One after another, so rooms of a shared queue do not wait on each other's locks. */
export function scheduleTopUps(roomIds: number[]): Promise<void> {
  return afterCommit(`topUpRooms(${roomIds.join(",")})`, async () => {
    for (const roomId of roomIds) await topUpRoom(roomId);
  });
}

export async function pumpTick(): Promise<void> {
  // Multi-edition: a closed edition has nothing to call.
  if (await isScopedEditionClosed(pool)) return;
  await callWaitingTeams();
  await announcePlaces();
  await emitPreCallWarnings();
}

async function callWaitingTeams(): Promise<void> {
  // A lock-free hint that skips full or idle rooms; `callNextForRoom` re-verifies under
  // lock. A room whose waiting teams all rest is asked again every tick, so the first rest to
  // end is called without another event.
  const { rows: rooms } = await pool.query(
    `SELECT rqs.room_id AS id
       FROM room_queue_state rqs
       JOIN rooms r ON r.id = rqs.room_id
       JOIN queue_settings qs ON qs.id = 1
       LEFT JOIN room_queue_groups rqg ON rqg.room_id = rqs.room_id
       LEFT JOIN queue_groups qg ON qg.id = rqg.queue_group_id
      WHERE rqs.is_paused = false
        AND r.event_key = current_edition()
        AND (qs.schedule_start_at IS NULL OR qs.schedule_start_at <= now())
        AND (qs.schedule_end_at IS NULL OR qs.schedule_end_at > now())
        AND (SELECT count(*) FROM queue_entries called
              WHERE called.assigned_room_id = rqs.room_id AND called.status = 'called'
            ) < ${ROOM_WAITING_CAPACITY_SQL}
        AND EXISTS (
          SELECT 1
            FROM room_queue_groups rqg
            JOIN queue_group_challenges qgc ON qgc.queue_group_id = rqg.queue_group_id
            JOIN queue_entries waiting ON waiting.challenge_id = qgc.challenge_id
                                      AND waiting.status = 'waiting'
           WHERE rqg.room_id = rqs.room_id
             AND ${notRestingSql("waiting.repo_id")}
        )
      ORDER BY rqs.room_id`,
  );

  for (const room of rooms as { id: number }[]) {
    await fillRoom(room.id);
  }
}

/** The team already got its warning in this call cycle, on any of its entries of the queue. */
const WARNED_SQL = `
  SELECT 1
    FROM queue_entries warned
    JOIN queue_group_challenges warned_group ON warned_group.challenge_id = warned.challenge_id
   WHERE warned_group.queue_group_id = p.queue_group_id
     AND warned.repo_id = p.repo_id
     AND warned.status = 'waiting'
     AND warned.precalled_at IS NOT NULL`;

type DueTeam = { repo_id: number; eta_minutes: number };

type PreCallClaim = {
  id: number;
  challenge_id: number;
  repo_id: number;
  eta_minutes: number;
};

async function openWindowPreCallThreshold(client: PoolClient): Promise<number | null> {
  const { rows } = await client.query(
    `SELECT pre_call_notification_eta_minutes,
            (schedule_start_at IS NULL OR schedule_start_at <= now())
            AND (schedule_end_at IS NULL OR schedule_end_at > now()) AS window_open
       FROM queue_settings WHERE id = 1 FOR SHARE`,
  );
  const settings = rows[0] as
    | { pre_call_notification_eta_minutes: number; window_open: boolean }
    | undefined;
  if (!settings?.window_open) return null;
  return Number(settings.pre_call_notification_eta_minutes ?? 10);
}

// Lock serving room states before the gate check so pauseRoom cannot commit between it
// and the claim.
async function lockServingRoomsAnyRunning(
  client: PoolClient,
  queueGroupId: number,
): Promise<boolean> {
  const { rows: servingRooms } = await client.query<{ room_id: number; is_paused: boolean }>(
    `SELECT rqs.room_id, rqs.is_paused
       FROM room_queue_groups rqg
       JOIN room_queue_state rqs ON rqs.room_id = rqg.room_id
      WHERE rqg.queue_group_id = $1
      ORDER BY rqs.room_id
      FOR UPDATE OF rqs`,
    [queueGroupId],
  );
  return servingRooms.some((room) => room.is_paused === false);
}

/**
 * H38: one transaction per queue group. The group row serializes pump workers, so of two
 * overlapping ticks the loser finds the teams already warned. The SSE push runs after
 * commit so a slow Valkey never holds locks.
 */
async function claimPreCallsForGroup(queueGroupId: number): Promise<PreCallClaim[]> {
  let publish: (() => Promise<void>) | null = null;
  const claimed = await withTransaction(async (client): Promise<PreCallClaim[]> => {
    const { rows: groupRows } = await client.query(
      `SELECT id FROM queue_groups WHERE id = $1 FOR UPDATE`,
      [queueGroupId],
    );
    if (groupRows.length === 0) return [];

    const threshold = await openWindowPreCallThreshold(client);
    if (threshold === null) return [];

    // Resolved after the group lock; a mixed or markerless graph fails closed.
    const groupMarker = await queueFixtureMarker(client, "queueGroup", queueGroupId);
    if (groupMarker === null) return [];

    if (!(await lockServingRoomsAnyRunning(client, queueGroupId))) return [];

    // Id order, matching queue ordering and call_next.
    await lockEvaluationEntriesForGroup(client, queueGroupId);

    // An entry inserted during the first inspection could have mixed the graph.
    if ((await queueFixtureMarker(client, "queueGroup", queueGroupId)) !== groupMarker) return [];

    // H38: the warning is about the call, so it follows call_rank, not the shown position.
    const { rows: unwarned } = await client.query<{ repo_id: number; call_rank: number }>(
      `SELECT p.repo_id, p.call_rank
         FROM (${queuePositionsSql("ARRAY[$1::int]")}) p
        WHERE p.is_test_account = $2
          AND p.call_rank IS NOT NULL
          AND ${notRestingSql("p.repo_id")}
          AND NOT EXISTS (${WARNED_SQL})
        ORDER BY p.call_rank`,
      [queueGroupId, groupMarker],
    );
    const estimate = (await readQueueEstimates(client, [queueGroupId])).get(queueGroupId);
    const due = unwarned.flatMap((team): DueTeam[] => {
      const minutes = estimate?.etaMinutes(team.call_rank, null) ?? null;
      return minutes !== null && minutes <= threshold
        ? [{ repo_id: team.repo_id, eta_minutes: minutes }]
        : [];
    });
    if (due.length === 0) return [];

    // H30, H38: ineligible, resting or busy-elsewhere teams are not warned.
    const dueRepoIds = due.map((team) => Number(team.repo_id));
    const { rows: ineligibleRows } = await client.query<{ repo_id: number }>(
      `SELECT repo_id FROM project_eligibility WHERE repo_id = ANY($1::int[]) AND eligible = false`,
      [dueRepoIds],
    );
    const ineligible = new Set(ineligibleRows.map((row) => Number(row.repo_id)));
    const eligibleRepoIds = dueRepoIds.filter((id) => !ineligible.has(id));
    const busy = await findBusyMemberRepoIds(client, eligibleRepoIds, {
      fixtureMarker: groupMarker,
    });
    const claimRepoIds = eligibleRepoIds.filter((id) => !busy.has(id));
    if (claimRepoIds.length === 0) return [];
    const etaByRepo = new Map(due.map((team) => [Number(team.repo_id), Number(team.eta_minutes)]));

    // The status and NULL predicates keep the claim atomic against a racing transition.
    const { rows: claimedRows } = await client.query<{
      id: number;
      challenge_id: number;
      repo_id: number;
    }>(
      `WITH claimable AS (
         SELECT qe.id
           FROM queue_entries qe
           JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
           JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
           JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
          WHERE qgc.queue_group_id = $1
            AND qe.repo_id = ANY($3::int[])
            AND qe.status = 'waiting'
            AND qe.precalled_at IS NULL
          ORDER BY qe.id
       ), claimed AS (
         UPDATE queue_entries qe
            SET precalled_at = now()
           FROM claimable c
          WHERE qe.id = c.id
            AND qe.status = 'waiting'
            AND qe.precalled_at IS NULL
          RETURNING qe.id, qe.challenge_id, qe.repo_id, qe.position
       )
       SELECT DISTINCT ON (repo_id) id, challenge_id, repo_id
         FROM claimed
        ORDER BY repo_id, position ASC NULLS LAST, id ASC`,
      [queueGroupId, groupMarker, claimRepoIds],
    );
    const result: PreCallClaim[] = claimedRows.map((row) => ({
      id: Number(row.id),
      challenge_id: Number(row.challenge_id),
      repo_id: Number(row.repo_id),
      eta_minutes: etaByRepo.get(Number(row.repo_id)) ?? threshold,
    }));
    if (result.length === 0) return [];

    publish = await prepareTeamPreCalls(
      client,
      result.map((team) => ({
        entryId: team.id,
        challengeId: team.challenge_id,
        repoId: team.repo_id,
        etaMinutes: Math.max(1, team.eta_minutes),
      })),
      groupMarker,
    );
    return result;
  });
  const after = publish as (() => Promise<void>) | null;
  if (after) await afterCommit(`pre-call group ${queueGroupId} publish`, after);
  return claimed;
}

/**
 * H38: once per call cycle. A lock-free pre-filter, so only groups with a due team pay
 * for the locking claim, which re-verifies everything.
 */
async function emitPreCallWarnings(): Promise<void> {
  const settings = (
    await pool.query(
      `SELECT pre_call_notification_eta_minutes,
              (schedule_start_at IS NULL OR schedule_start_at <= now())
              AND (schedule_end_at IS NULL OR schedule_end_at > now()) AS window_open
         FROM queue_settings WHERE id = 1`,
    )
  ).rows[0];
  if (!settings?.window_open || (await readPlaces(pool)).hidden) return;
  const threshold = Number(settings.pre_call_notification_eta_minutes ?? 10);

  const { rows: groups } = await pool.query<{ queue_group_id: number }>(
    `SELECT DISTINCT qgc.queue_group_id
       FROM queue_group_challenges qgc
       JOIN room_queue_groups rqg ON rqg.queue_group_id = qgc.queue_group_id
       JOIN room_queue_state rqs ON rqs.room_id = rqg.room_id AND rqs.is_paused = false
       JOIN queue_groups qg ON qg.id = qgc.queue_group_id AND qg.event_key = current_edition()
      WHERE EXISTS (
        SELECT 1 FROM queue_entries qe
         WHERE qe.challenge_id = qgc.challenge_id
           AND qe.status = 'waiting'
           AND qe.precalled_at IS NULL
      )
      ORDER BY qgc.queue_group_id`,
  );

  if (groups.length === 0) return;
  const groupIds = groups.map((group) => Number(group.queue_group_id));
  let markers: Map<number, boolean | null>;
  try {
    markers = await queueGroupFixtureMarkers(pool, groupIds);
  } catch (err) {
    console.error("[queue] unable to resolve pre-call group markers", err);
    return;
  }
  const scoped = groupIds.filter((id) => markers.get(id) != null);
  if (scoped.length === 0) return;

  const { rows: nextUnwarned } = await pool.query<{ queue_group_id: number; call_rank: number }>(
    `WITH g AS (
       SELECT * FROM unnest($1::int[], $2::boolean[]) AS t(id, marker)
     )
     SELECT p.queue_group_id, min(p.call_rank)::int AS call_rank
       FROM (${queuePositionsSql("$1::int[]")}) p
       JOIN g ON g.id = p.queue_group_id AND g.marker = p.is_test_account
      WHERE p.call_rank IS NOT NULL
        AND ${notRestingSql("p.repo_id")}
        AND NOT EXISTS (${WARNED_SQL})
      GROUP BY p.queue_group_id
      ORDER BY p.queue_group_id`,
    [scoped, scoped.map((id) => markers.get(id) === true)],
  );
  const estimates = await readQueueEstimates(
    pool,
    nextUnwarned.map((row) => row.queue_group_id),
  );
  for (const { queue_group_id, call_rank } of nextUnwarned) {
    const minutes = estimates.get(queue_group_id)?.etaMinutes(call_rank, null) ?? null;
    if (minutes !== null && minutes <= threshold) await claimPreCallsForGroup(queue_group_id);
  }
}

registerWorker(QUEUE_PUMP_QUEUE_NAME, async () => {
  await pumpTick();
});

/** Not scheduled in tests, which call pumpTick() directly. */
export async function scheduleQueuePump(intervalMs = 5000): Promise<void> {
  await getQueue(QUEUE_PUMP_QUEUE_NAME).add(
    "tick",
    {},
    {
      repeat: { every: intervalMs },
      jobId: "queue-pump-tick",
      removeOnComplete: true,
      removeOnFail: { age: 24 * 60 * 60, count: 1_000 },
    },
  );
}
