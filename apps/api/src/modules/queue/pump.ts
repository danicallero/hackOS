import type { PoolClient } from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import { afterCommit } from "../../lib/after-commit.js";
import { isScopedEditionClosed } from "../../lib/edition.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";
import { queueFixtureMarker } from "./broadcast.js";
import { queueGroupFixtureMarkers } from "./fixture-scope.js";
import { findBusyMemberRepoIds } from "./guard.js";
import { prepareTeamPreCalls } from "./notify.js";
import { callNextForRoom } from "./service.js";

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

export async function pumpTick(): Promise<void> {
  // Multi-edition: a closed edition has nothing to call.
  if (await isScopedEditionClosed(pool)) return;
  // A lock-free hint that skips full or idle rooms; `callNextForRoom` re-verifies under
  // lock.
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
            ) < COALESCE(qg.max_in_waiting_area, rqs.max_in_waiting_area)
        AND EXISTS (
          SELECT 1
            FROM room_queue_groups rqg
            JOIN queue_group_challenges qgc ON qgc.queue_group_id = rqg.queue_group_id
            JOIN queue_entries waiting ON waiting.challenge_id = qgc.challenge_id
                                      AND waiting.status = 'waiting'
           WHERE rqg.room_id = rqs.room_id
        )
      ORDER BY rqs.room_id`,
  );

  for (const room of rooms as { id: number }[]) {
    await fillRoom(room.id);
  }

  await emitPreCallWarnings();
}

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
    await client.query(
      `SELECT qe.id
         FROM queue_group_challenges qgc
         JOIN queue_entries qe ON qe.challenge_id = qgc.challenge_id
        WHERE qgc.queue_group_id = $1
        ORDER BY qe.id
        FOR UPDATE`,
      [queueGroupId],
    );

    // An entry inserted during the first inspection could have mixed the graph.
    if ((await queueFixtureMarker(client, "queueGroup", queueGroupId)) !== groupMarker) return [];

    // #997: pace is a property of the shared queue (queue_group_pace).
    const { rows: due } = await client.query<DueTeam>(
      `WITH group_waiting AS (
         SELECT qe.id, qe.repo_id, qe.position, qe.precalled_at,
                ROW_NUMBER() OVER (
                  PARTITION BY qe.repo_id
                  ORDER BY qe.position ASC NULLS LAST, qe.id ASC
                ) AS repo_rank
           FROM queue_entries qe
           JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
           JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
           JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
          WHERE qgc.queue_group_id = $1
            AND qe.status = 'waiting'
       ), ranked AS MATERIALIZED (
         SELECT gw.repo_id,
                ROW_NUMBER() OVER (
                  ORDER BY gw.position ASC NULLS LAST, gw.id ASC
                ) AS rank
           FROM group_waiting gw
          WHERE gw.repo_rank = 1
            AND NOT EXISTS (
              SELECT 1
                FROM queue_entries active
                JOIN queue_group_challenges active_qgc
                  ON active_qgc.challenge_id = active.challenge_id
               WHERE active_qgc.queue_group_id = $1
                 AND active.repo_id = gw.repo_id
                 AND active.status IN ('called', 'in_room', 'presenting', 'completed')
            )
            AND NOT EXISTS (
              SELECT 1 FROM group_waiting warned
               WHERE warned.repo_id = gw.repo_id AND warned.precalled_at IS NOT NULL
            )
       )
       SELECT ranked.repo_id,
              (ranked.rank * pace.minutes_per_slot)::double precision AS eta_minutes
         FROM ranked, queue_group_pace($1) pace
        WHERE ranked.rank * pace.minutes_per_slot <= $3
        ORDER BY ranked.rank`,
      [queueGroupId, groupMarker, threshold],
    );
    if (due.length === 0) return [];

    // H30, H38: ineligible or busy-elsewhere teams are not warned.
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
        etaMinutes: Math.round(team.eta_minutes),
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
  if (!settings?.window_open) return;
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

  const { rows: dueGroups } = await pool.query<{ queue_group_id: number }>(
    `WITH g AS (
       SELECT * FROM unnest($1::int[], $2::boolean[]) AS t(id, marker)
     ), group_waiting AS (
       SELECT g.id AS group_id, qe.id, qe.repo_id, qe.position, qe.precalled_at,
              ROW_NUMBER() OVER (
                PARTITION BY g.id, qe.repo_id
                ORDER BY qe.position ASC NULLS LAST, qe.id ASC
              ) AS repo_rank
         FROM g
         JOIN queue_group_challenges qgc ON qgc.queue_group_id = g.id
         JOIN queue_entries qe ON qe.challenge_id = qgc.challenge_id
         JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = g.marker
         JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = g.marker
        WHERE qe.status = 'waiting'
     ), ranked AS (
       SELECT gw.group_id,
              ROW_NUMBER() OVER (
                PARTITION BY gw.group_id
                ORDER BY gw.position ASC NULLS LAST, gw.id ASC
              ) AS rank
         FROM group_waiting gw
        WHERE gw.repo_rank = 1
          AND NOT EXISTS (
            SELECT 1
              FROM queue_entries active
              JOIN queue_group_challenges active_qgc
                ON active_qgc.challenge_id = active.challenge_id
             WHERE active_qgc.queue_group_id = gw.group_id
               AND active.repo_id = gw.repo_id
               AND active.status IN ('called', 'in_room', 'presenting', 'completed')
          )
          AND NOT EXISTS (
            SELECT 1 FROM group_waiting warned
             WHERE warned.group_id = gw.group_id
               AND warned.repo_id = gw.repo_id
               AND warned.precalled_at IS NOT NULL
          )
     )
     SELECT DISTINCT ranked.group_id AS queue_group_id
       FROM ranked
       CROSS JOIN LATERAL queue_group_pace(ranked.group_id) pace
      WHERE ranked.rank * pace.minutes_per_slot <= $3
      ORDER BY queue_group_id`,
    [scoped, scoped.map((id) => markers.get(id) === true), threshold],
  );
  for (const { queue_group_id } of dueGroups) {
    await claimPreCallsForGroup(Number(queue_group_id));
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
