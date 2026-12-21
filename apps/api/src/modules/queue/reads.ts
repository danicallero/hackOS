import { pool, type Queryable } from "../../db/pool.js";
import { NotFoundError } from "../../lib/errors.js";
import { queueRoomFixtureMarkers } from "./broadcast.js";
import { assertQueueChallengeReadScope, assertQueueEntryScope } from "./fixture-scope.js";
import { QUEUE_GROUP_LABEL_JOIN, QUEUE_GROUP_LABEL_SQL } from "./groups.js";
import { REPO_MEMBER_RELATION_SQL } from "./membership.js";

const QUEUE_ENTRY_SELECT = `qe.*, r.name AS repo_name, r.description AS repo_description,
 r.github_url AS repo_github_url,r.demo_url AS repo_demo_url,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('userId',u.id,'email',u.email,'name',u.name,'surname',u.surname,'image',CASE WHEN u.photo_key IS NOT NULL THEN '/api/users/'||u.id||'/photo?v='||left(regexp_replace(u.photo_key,'^.*/',''),12) END,'source','native','matchType','manual') ORDER BY u.name,u.id)
 FROM submissions s JOIN users u ON u.id=s.user_id
 WHERE s.repo_id=qe.repo_id AND s.status='active' AND u.account_state='active' AND u.anonymized_at IS NULL AND u.is_test_account=r.is_test_account),'[]'::jsonb) AS repo_members`;

/**
 * The read-only label a room's queue carries (H29/H41/H46): the queue_group's
 * enterprise, plus the group's name. The name is always `display_name` — a
 * solo group's name follows its challenge's title, so a 1:1 group still
 * shows the challenge title and a merged one shows the admin-chosen name of
 * the shared queue. `id` stays a member challenge id the judging panel and TV
 * already key off; `judging_panel_criteria` is the single form every team in
 * this queue is scored with, which for a merged group is the group's own.
 */
async function roomQueueLabels(roomIds: number[]) {
  const labels = new Map<
    number,
    {
      id: number | null;
      title: string;
      enterprise_name: string;
      queue_group_id: number;
      queue_group_name: string;
      challenge_count: number;
      judging_panel_criteria: unknown[] | null;
    }
  >();
  if (roomIds.length === 0) return labels;
  const { rows } = await pool.query(
    `SELECT DISTINCT ON (rqg.room_id)
            rqg.room_id, c.id, c.title, qg.id AS queue_group_id, qg.display_name,
            e.name AS enterprise_name,
            COALESCE(qg.judging_panel_criteria, c.judging_panel_criteria) AS judging_panel_criteria,
            (SELECT COUNT(*)::int FROM queue_group_challenges q
              WHERE q.queue_group_id = qg.id) AS challenge_count
       FROM room_queue_groups rqg
       JOIN queue_groups qg ON qg.id = rqg.queue_group_id
       JOIN enterprises e ON e.id = qg.enterprise_id
       LEFT JOIN LATERAL (
         SELECT ch.id, ch.title, ch.judging_panel_criteria
           FROM queue_group_challenges qgc
           JOIN challenges ch ON ch.id = qgc.challenge_id AND ch.is_test_account = false
          WHERE qgc.queue_group_id = qg.id
          ORDER BY ch.id ASC
          LIMIT 1
       ) c ON true
      WHERE rqg.room_id = ANY($1::int[])
        AND NOT EXISTS (
          SELECT 1
            FROM queue_group_challenges hidden_qgc
            JOIN challenges hidden_c ON hidden_c.id = hidden_qgc.challenge_id
           WHERE hidden_qgc.queue_group_id = qg.id
             AND hidden_c.is_test_account = true
        )
      ORDER BY rqg.room_id, qg.id`,
    [roomIds],
  );
  for (const row of rows) {
    labels.set(Number(row.room_id), {
      id: row.id === null ? null : Number(row.id),
      title: row.display_name,
      enterprise_name: row.enterprise_name,
      queue_group_id: Number(row.queue_group_id),
      queue_group_name: row.display_name,
      challenge_count: Number(row.challenge_count),
      judging_panel_criteria: Array.isArray(row.judging_panel_criteria)
        ? row.judging_panel_criteria
        : null,
    });
  }
  return labels;
}

/**
 * The visible/callable waiting queue for a set of challenges sharing one
 * queue_group, ordered by the single group-wide ordering key space.
 *
 * H46 "call once" (§8 Q1): a repo that applied to several of the group's
 * challenges is ONE line item, at its best position, carrying every
 * challenge id it is queued for. `queue_entries` still holds one row per
 * (challenge, repo) — the merge is purely at this read layer, so
 * `UNIQUE(challenge_id, repo_id)` and every per-challenge invariant are
 * untouched. `DISTINCT ON` is a no-op for a 1:1 group (one challenge cannot
 * yield two rows for one repo), so today's output is byte-identical.
 */
async function waitingQueueViews(challengeSets: number[][]) {
  // biome-ignore lint/suspicious/noExplicitAny: pg rows are untyped, as in the single-room reads this replaced
  const result: any[][] = challengeSets.map(() => []);
  const keys: number[] = [];
  const ids: number[] = [];
  challengeSets.forEach((set, key) => {
    for (const id of set) {
      keys.push(key);
      ids.push(id);
    }
  });
  if (ids.length === 0) return result;
  // `sets` carries one (set key, challenge id) pair per challenge so every
  // room's challenge set is evaluated independently in a single statement.
  const { rows } = await pool.query(
    `WITH sets AS (
       SELECT k, challenge_id FROM unnest($1::int[], $2::int[]) AS t(k, challenge_id)
     )
     SELECT * FROM (
       SELECT DISTINCT ON (s.k, qe.repo_id) s.k AS set_key, ${QUEUE_ENTRY_SELECT},
              (SELECT COALESCE(jsonb_agg(DISTINCT o.challenge_id), '[]'::jsonb)
                 FROM queue_entries o
                 JOIN sets so ON so.k = s.k AND so.challenge_id = o.challenge_id
                WHERE o.repo_id = qe.repo_id
                  AND o.status = 'waiting') AS queued_challenge_ids
         FROM sets s
         JOIN queue_entries qe ON qe.challenge_id = s.challenge_id AND qe.status = 'waiting'
         JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = false
        WHERE
          -- Same filter callNextForRoom applies: a team already called or
          -- judged for another of the group's challenges is done with the
          -- group, so it is no longer a waiting line item. Never matches for
          -- a 1:1 group.
          NOT EXISTS (
            SELECT 1 FROM queue_entries sib
              JOIN sets ss ON ss.k = s.k AND ss.challenge_id = sib.challenge_id
             WHERE sib.repo_id = qe.repo_id
               AND sib.id <> qe.id
               AND sib.status IN ('called', 'in_room', 'presenting', 'completed')
          )
        ORDER BY s.k, qe.repo_id, qe.position ASC NULLS LAST, qe.id ASC
     ) merged
      ORDER BY merged.set_key, merged.position ASC NULLS LAST, merged.id ASC`,
    [keys, ids],
  );
  // The displayed queue position is "how many teams are ahead of entering
  // the waiting room" — a rank over `waiting` entries only (ordering.ts).
  // Each set's rows are already the deduped, `status = 'waiting'` set in that
  // exact order, so the 1-based index within the set *is* that rank.
  for (const { set_key, ...row } of rows) {
    const bucket = result[Number(set_key)] ?? [];
    bucket.push({ ...row, position: bucket.length + 1 });
  }
  return result;
}

/**
 * The whole of one queue, as a queue: every team in it, in order, with the
 * position and status each currently holds (H46). This is the queue-keyed
 * read behind the queue-management view — `roomView` answers "what is
 * happening in this room", which cannot show a queue that no room serves yet,
 * and shows a queue served by two rooms twice.
 *
 * Deduped per repo exactly as the callable queue is: a team queued for
 * several of a shared queue's challenges is ONE line, at its best position,
 * named by the queue group rather than by an individual challenge.
 */
export async function queueGroupQueue(queueGroupId: number, fixtureMarker = false) {
  const group = (
    await pool.query(
      `SELECT qg.id, qg.display_name, qg.enterprise_id, e.name AS enterprise_name
         FROM queue_groups qg
         JOIN enterprises e ON e.id = qg.enterprise_id
        WHERE qg.id = $1
          AND qg.event_key = current_edition()
          AND NOT EXISTS (
            SELECT 1
              FROM queue_group_challenges hidden_qgc
              JOIN challenges hidden_c ON hidden_c.id = hidden_qgc.challenge_id
             WHERE hidden_qgc.queue_group_id = qg.id
               AND hidden_c.is_test_account = NOT $2::boolean
          )`,
      [queueGroupId, fixtureMarker],
    )
  ).rows[0];
  if (!group) throw new NotFoundError("Queue group not found", { queueGroupId });

  const { rows: challenges } = await pool.query(
    `SELECT c.id, c.title
       FROM queue_group_challenges qgc
       JOIN challenges c ON c.id = qgc.challenge_id
      WHERE qgc.queue_group_id = $1 AND c.is_test_account = $2
      ORDER BY c.id ASC`,
    [queueGroupId, fixtureMarker],
  );
  const challengeIds = challenges.map((c: { id: number }) => Number(c.id));
  if (challengeIds.length === 0) {
    return { group, challenges, entries: [] };
  }

  // One line per team. The chosen row is the one furthest through the queue
  // (presenting > in_room > called > waiting > done), then the best position —
  // so a team already in a room shows as in that room, not as still waiting
  // for the group's other challenge.
  const { rows: entries } = await pool.query(
    `SELECT * FROM (
       SELECT DISTINCT ON (qe.repo_id)
              qe.id, qe.repo_id, qe.challenge_id, qe.status, qe.position,
              qe.called_at, qe.assigned_room_id,
              r.name AS repo_name,
              rm.name AS room_name,
              qg.display_name AS queue_name,
              (SELECT COALESCE(jsonb_agg(DISTINCT o.challenge_id), '[]'::jsonb)
                 FROM queue_entries o
                WHERE o.repo_id = qe.repo_id AND o.challenge_id = ANY($1)) AS queued_challenge_ids,
              (ar.attempt_id IS NOT NULL) AS has_review,
              ar.status AS review_status
         FROM queue_entries qe
         JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
         JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
         JOIN queue_group_challenges qgc
           ON qgc.challenge_id = qe.challenge_id
          AND qgc.queue_group_id = $3
         JOIN queue_groups qg ON qg.id = qgc.queue_group_id
         LEFT JOIN rooms rm ON rm.id = qe.assigned_room_id
         LEFT JOIN attempt_review ar ON ar.attempt_id = qe.id
        WHERE qe.challenge_id = ANY($1)
          AND qe.status NOT IN ('cancelled', 'disqualified')
        ORDER BY qe.repo_id,
                 CASE qe.status
                   WHEN 'presenting' THEN 0 WHEN 'in_room' THEN 1 WHEN 'called' THEN 2
                   WHEN 'waiting' THEN 3 ELSE 4 END,
                 qe.position ASC NULLS LAST, qe.id ASC
     ) merged
      ORDER BY CASE merged.status
                 WHEN 'presenting' THEN 0 WHEN 'in_room' THEN 1 WHEN 'called' THEN 2
                 WHEN 'waiting' THEN 3 ELSE 4 END,
               merged.position ASC NULLS LAST, merged.id ASC`,
    [challengeIds, fixtureMarker, queueGroupId],
  );

  // Same "teams ahead of entering the waiting room" rank as everywhere else:
  // count only `waiting` rows. `entries` is already ordered
  // presenting/in_room/called first, then `waiting` by position ASC, so a
  // running counter over just the `waiting` rows gives the right rank
  // without a second query. Every other status has already entered (or
  // passed through) the waiting room, so it gets no display position.
  let waitingRank = 0;
  const ranked = entries.map((entry) => {
    if (entry.status !== "waiting") return { ...entry, position: null };
    waitingRank += 1;
    return { ...entry, position: waitingRank };
  });

  return { group, challenges, entries: ranked };
}

/** H40: counts by status for the challenge progress panel. */
export async function challengeProgress(challengeId: number, fixtureMarker: boolean) {
  await assertQueueChallengeReadScope(pool, challengeId, fixtureMarker);
  const { rows } = await pool.query(
    `SELECT qe.status, COUNT(*)::int AS count
       FROM queue_entries qe
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
      WHERE qe.challenge_id = $1
      GROUP BY qe.status`,
    [challengeId, fixtureMarker],
  );
  const counts: Record<string, number> = {};
  for (const r of rows as { status: string; count: number }[]) counts[r.status] = r.count;
  const known = ["waiting", "called", "in_room", "presenting", "completed", "disqualified"];
  const other = Object.entries(counts).reduce(
    (acc, [k, v]) => (known.includes(k) ? acc : acc + v),
    0,
  );

  // Shared across every room judging this challenge (multi-room challenges
  // share one logical queue), so this is a challenge-wide average, not per-room.
  const { rows: avgRows } = await pool.query(
    `SELECT AVG(EXTRACT(EPOCH FROM (qe.completed_at - qe.presentation_started_at)) / 60) AS avg_minutes
       FROM queue_entries qe
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
      WHERE qe.challenge_id = $1 AND qe.status = 'completed'
        AND qe.completed_at IS NOT NULL AND qe.presentation_started_at IS NOT NULL`,
    [challengeId, fixtureMarker],
  );
  const avgEvaluationMinutes =
    avgRows[0].avg_minutes != null ? Number(avgRows[0].avg_minutes) : null;

  return {
    challengeId,
    waiting: counts.waiting ?? 0,
    called: counts.called ?? 0,
    inProgress: (counts.in_room ?? 0) + (counts.presenting ?? 0),
    evaluated: counts.completed ?? 0,
    disqualified: counts.disqualified ?? 0,
    other,
    byStatus: counts,
    avgEvaluationMinutes,
  };
}

/**
 * H41: per-room presenting/called/next — feeds both the operator panel and
 * the TV. `includeCrossRoomSkips` (#203) is opt-in and only ever passed by
 * the authenticated operator/judge route: it names other teams and rooms, so
 * it must never reach the public, unauthenticated TV feed.
 */
export async function roomView(roomId: number, opts: { includeCrossRoomSkips?: boolean } = {}) {
  const [view] = await roomViews([roomId], opts);
  if (!view) throw new NotFoundError("Room not found", { roomId });
  return view;
}

function groupByRoom<Row, Value>(
  rows: Row[],
  roomId: (row: Row) => unknown,
  value: (row: Row) => Value,
) {
  const byRoom = new Map<number, Value[]>();
  for (const row of rows) {
    const id = Number(roomId(row));
    const list = byRoom.get(id) ?? [];
    list.push(value(row));
    byRoom.set(id, list);
  }
  return byRoom;
}

async function roomStates(roomIds: number[]) {
  const { rows } = await pool.query(
    `SELECT rqs.*,
            COALESCE(qg.max_in_waiting_area, rqs.max_in_waiting_area)::int
              AS effective_max_in_waiting_area
       FROM room_queue_state rqs
       LEFT JOIN room_queue_groups rqg ON rqg.room_id = rqs.room_id
       LEFT JOIN queue_groups qg ON qg.id = rqg.queue_group_id
      WHERE rqs.room_id = ANY($1::int[])`,
    [roomIds],
  );
  return new Map<number, Record<string, unknown>>(
    rows.map(({ effective_max_in_waiting_area, ...row }) => [
      Number(row.room_id),
      { ...row, max_in_waiting_area: effective_max_in_waiting_area },
    ]),
  );
}

async function activeEntryByRoom(roomIds: number[]) {
  const { rows } = await pool.query(
    `SELECT DISTINCT ON (qe.assigned_room_id) ${QUEUE_ENTRY_SELECT}
       FROM queue_entries qe
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = false
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = false
       JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
       JOIN room_queue_groups rqg
         ON rqg.room_id = qe.assigned_room_id
        AND rqg.queue_group_id = qgc.queue_group_id
      WHERE qe.assigned_room_id = ANY($1::int[]) AND qe.status IN ('in_room', 'presenting')
      ORDER BY qe.assigned_room_id, qe.id`,
    [roomIds],
  );
  return new Map<number, Record<string, unknown>>(
    rows.map((row) => [Number(row.assigned_room_id), row]),
  );
}

async function calledEntriesByRoom(roomIds: number[]) {
  const { rows } = await pool.query(
    `SELECT ${QUEUE_ENTRY_SELECT}
       FROM queue_entries qe
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = false
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = false
       JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
       JOIN room_queue_groups rqg
         ON rqg.room_id = qe.assigned_room_id
        AND rqg.queue_group_id = qgc.queue_group_id
      WHERE qe.assigned_room_id = ANY($1::int[]) AND qe.status = 'called'
      ORDER BY qe.called_at ASC NULLS LAST, qe.id ASC`,
    [roomIds],
  );
  // `called` teams have already entered the waiting room, so they have no
  // "teams ahead of entering it" number — never show the stale combined
  // ordering value here.
  return groupByRoom(
    rows,
    (row) => row.assigned_room_id,
    (row) => ({ ...row, position: null }),
  );
}

async function roomChallengeIds(roomIds: number[]) {
  const { rows } = await pool.query(
    `SELECT rqg.room_id, qgc.challenge_id
       FROM room_queue_groups rqg
       JOIN queue_group_challenges qgc ON qgc.queue_group_id = rqg.queue_group_id
       JOIN challenges c ON c.id = qgc.challenge_id AND c.is_test_account = false
      WHERE rqg.room_id = ANY($1::int[])
      ORDER BY rqg.room_id, qgc.challenge_id ASC`,
    [roomIds],
  );
  return groupByRoom(
    rows,
    (row) => row.room_id,
    (row) => Number(row.challenge_id),
  );
}

// The whole group queue: the operator/judge panel shows every upcoming
// team, not just the head (the waiting-area top-up is bounded separately by
// max_in_waiting_area in the pump). Rooms serving the same challenge set
// share one evaluation.
async function waitingQueueByRoom(roomIds: number[], challengeIdsByRoom: Map<number, number[]>) {
  const setIndexByKey = new Map<string, number>();
  const challengeSets: number[][] = [];
  const setIndexByRoom = new Map<number, number>();
  for (const roomId of roomIds) {
    const set = challengeIdsByRoom.get(roomId) ?? [];
    if (set.length === 0) continue;
    const key = set.join(",");
    let index = setIndexByKey.get(key);
    if (index === undefined) {
      index = challengeSets.length;
      setIndexByKey.set(key, index);
      challengeSets.push(set);
    }
    setIndexByRoom.set(roomId, index);
  }
  const waitingSets = await waitingQueueViews(challengeSets);
  const withEta = await withEtaMinutes(waitingSets.flat());
  const etaBySet = new Map<number, typeof withEta>();
  let offset = 0;
  waitingSets.forEach((set, index) => {
    etaBySet.set(index, withEta.slice(offset, offset + set.length));
    offset += set.length;
  });
  return new Map<number, typeof withEta>(
    roomIds.map((roomId) => {
      const index = setIndexByRoom.get(roomId);
      return [roomId, index === undefined ? [] : (etaBySet.get(index) ?? [])];
    }),
  );
}

/**
 * Set-based {@link roomView}: the same projection for many rooms using one
 * query per concern (rooms, state, active, called, challenge sets, labels,
 * waiting queues, ETA, cross-room skips) instead of one set per room. Rooms
 * that do not exist are omitted; the result follows the order of `roomIds`.
 */
export async function roomViews(roomIds: number[], opts: { includeCrossRoomSkips?: boolean } = {}) {
  const ids = [...new Set(roomIds)];
  if (ids.length === 0) return [];
  const { rows: roomRows } = await pool.query(
    `SELECT * FROM rooms WHERE id = ANY($1::int[]) AND event_key = current_edition()`,
    [ids],
  );
  const roomById = new Map<number, Record<string, unknown>>(
    roomRows.map((row) => [Number(row.id), row]),
  );
  const present = ids.filter((id) => roomById.has(id));
  if (present.length === 0) return [];

  const stateByRoom = await roomStates(present);
  const activeByRoom = await activeEntryByRoom(present);
  const calledByRoom = await calledEntriesByRoom(present);
  const challengeIdsByRoom = await roomChallengeIds(present);

  // H29/H46: a room serves one queue_group. The judging panel renders it as a
  // read-only label, so expose it directly. A 1:1 group (every group today)
  // labels itself with its challenge's own title; a merged group uses the
  // admin-chosen group name, which is what the shared queue is called.
  // H41: the TV shows the sponsoring enterprise above that title.
  const labelByRoom = await roomQueueLabels(present);
  const nextByRoom = await waitingQueueByRoom(present, challengeIdsByRoom);

  // H30/#203: read-only projection of the same cross-room busy-member guard
  // callNextForRoom enforces (guard.ts) — explains, without mutating
  // anything, why a waiting team at the top of the queue was not (yet)
  // called into THIS room. Recomputed on every read, so it clears the moment
  // the blocking member's other entry leaves called/in_room/presenting.
  const skipsByRoom = opts.includeCrossRoomSkips
    ? await crossRoomSkipReasons(
        present.map((roomId) => ({
          roomId,
          entries: nextByRoom.get(roomId) ?? [],
        })),
      )
    : new Map<number, CrossRoomSkip[]>();

  return present.map((roomId) => ({
    room: roomById.get(roomId) as Record<string, unknown> & {
      id: number;
      name: string;
      location?: string | null;
    },
    state: (stateByRoom.get(roomId) ?? undefined) as { is_paused?: boolean } | undefined,
    challenge: labelByRoom.get(roomId) ?? null,
    active: activeByRoom.get(roomId) ?? null,
    called: calledByRoom.get(roomId) ?? [],
    next: nextByRoom.get(roomId) ?? [],
    crossRoomSkips: skipsByRoom.get(roomId) ?? [],
  }));
}

type WaitingRow = { id: number; repo_id: number; challenge_id: number; position: number | null };

/** Why call_next passed over a waiting entry without moving it. */
export type CrossRoomSkip =
  | {
      entryId: number;
      position: number | null;
      reason: "busy_member";
      blockingRoomId: number;
      blockingRoomName: string;
      blockingTeamName: string;
      blockingStatus: string;
      positionPreserved: true;
    }
  | {
      entryId: number;
      position: number | null;
      reason: "ineligible";
      positionPreserved: true;
    };

/**
 * For each given waiting entry, reports why call_next skips it: the project
 * is not eligible for judging (H38, checked first, as call_next does), or
 * the OTHER live queue_entries row (called/in_room/presenting) that shares a
 * team member (H30). Mirrors `isRepoIneligibleForJudging` and
 * `findBusyMemberEntry` (guard.ts), minus the advisory lock — this is
 * informational only, never used to decide a transition. Exposes just enough
 * context to explain the skip (blocking room + team name) without leaking
 * which specific member is shared.
 */
async function crossRoomSkipReasons(
  rooms: { roomId: number; entries: WaitingRow[] }[],
): Promise<Map<number, CrossRoomSkip[]>> {
  const result = new Map<number, CrossRoomSkip[]>();
  const pairs = rooms.flatMap(({ roomId, entries }) => entries.map((entry) => ({ roomId, entry })));
  if (pairs.length === 0) return result;
  const { rows: ineligibleRows } = await pool.query<{ id: number }>(
    `SELECT repo_id AS id FROM project_eligibility WHERE repo_id = ANY($1) AND eligible = false`,
    [[...new Set(pairs.map(({ entry }) => entry.repo_id))]],
  );
  const ineligible = new Set(ineligibleRows.map((r) => r.id));
  // One (room, entry) pair per row: the same shared-queue entry is evaluated
  // against each room that lists it, excluding only the entry itself.
  const { rows } = await pool.query(
    `WITH repo_members AS (${REPO_MEMBER_RELATION_SQL}),
          pairs AS (
            SELECT room_id, entry_id FROM unnest($1::int[], $2::int[]) AS t(room_id, entry_id)
          )
     SELECT DISTINCT ON (p.room_id, qe.id)
            p.room_id,
            qe.id AS entry_id,
            br.id AS blocking_room_id, br.name AS blocking_room_name,
            bqe.status AS blocking_status, brepo.name AS blocking_team_name
       FROM pairs p
       JOIN queue_entries qe ON qe.id = p.entry_id
       JOIN repo_members s1 ON s1.repo_id = qe.repo_id
       JOIN repo_members s2 ON s2.user_id = s1.user_id
       JOIN queue_entries bqe ON bqe.repo_id = s2.repo_id
                              AND bqe.status IN ('called', 'in_room', 'presenting')
                              AND bqe.id <> qe.id
                              AND bqe.event_key = qe.event_key
       JOIN rooms br ON br.id = bqe.assigned_room_id
       JOIN repos brepo ON brepo.id = bqe.repo_id
      ORDER BY p.room_id, qe.id, bqe.id`,
    [pairs.map(({ roomId }) => roomId), pairs.map(({ entry }) => entry.id)],
  );
  const byPair = new Map(
    (
      rows as {
        room_id: number;
        entry_id: number;
        blocking_room_id: number;
        blocking_room_name: string;
        blocking_status: string;
        blocking_team_name: string;
      }[]
    ).map((r) => [`${r.room_id}:${r.entry_id}`, r]),
  );
  // H30 guarantee: a skip never reorders the queue, only call_next does.
  for (const { roomId, entries } of rooms) {
    result.set(
      roomId,
      entries.flatMap((e): CrossRoomSkip[] => {
        if (ineligible.has(e.repo_id)) {
          return [
            { entryId: e.id, position: e.position, reason: "ineligible", positionPreserved: true },
          ];
        }
        const r = byPair.get(`${roomId}:${e.id}`);
        if (!r) return [];
        return [
          {
            entryId: e.id,
            position: e.position,
            reason: "busy_member",
            blockingRoomId: r.blocking_room_id,
            blockingRoomName: r.blocking_room_name,
            blockingTeamName: r.blocking_team_name,
            blockingStatus: r.blocking_status,
            positionPreserved: true,
          },
        ];
      }),
    );
  }
  return result;
}

/** H46 read surface: current room -> enterprise pool, serving queue_group, and the judges that follow. */
export async function roomAssignments(roomId: number) {
  const room = (
    await pool.query(`SELECT * FROM rooms WHERE id = $1 AND event_key = current_edition()`, [
      roomId,
    ])
  ).rows[0];
  if (!room) throw new NotFoundError("Room not found", { roomId });

  const enterprise =
    (
      await pool.query(
        `SELECT re.enterprise_id, e.name AS enterprise_name,
                re.assigned_at, re.assigned_by,
                u.name AS assigned_by_name, u.surname AS assigned_by_surname,
                u.email AS assigned_by_email
           FROM room_enterprises re
           JOIN enterprises e ON e.id = re.enterprise_id
           LEFT JOIN users u ON u.id = re.assigned_by
          WHERE re.room_id = $1`,
        [roomId],
      )
    ).rows[0] ?? null;

  const queueGroup =
    (
      await pool.query(
        `SELECT qg.id, qg.display_name, qg.enterprise_id, e.name AS enterprise_name,
                rqg.assigned_at, rqg.assigned_by,
                u.name AS assigned_by_name, u.surname AS assigned_by_surname,
                u.email AS assigned_by_email
           FROM room_queue_groups rqg
           JOIN queue_groups qg ON qg.id = rqg.queue_group_id
           JOIN enterprises e ON e.id = qg.enterprise_id
           LEFT JOIN users u ON u.id = rqg.assigned_by
          WHERE rqg.room_id = $1
            AND NOT EXISTS (
              SELECT 1
                FROM queue_group_challenges hidden_qgc
                JOIN challenges hidden_c ON hidden_c.id = hidden_qgc.challenge_id
               WHERE hidden_qgc.queue_group_id = qg.id
                 AND hidden_c.is_test_account = true
            )`,
        [roomId],
      )
    ).rows[0] ?? null;

  // Every challenge the room judges, reached through its queue_group — one
  // row for a 1:1 group, so this keeps the shape the old room_challenges read
  // returned.
  const challengeAssignments = await pool.query(
    `SELECT qgc.challenge_id, c.title, c.visibility, rqg.assigned_at, rqg.assigned_by,
            rqg.queue_group_id, qg.display_name AS queue_group_name,
            u.name AS assigned_by_name, u.surname AS assigned_by_surname, u.email AS assigned_by_email
       FROM room_queue_groups rqg
       JOIN queue_groups qg ON qg.id = rqg.queue_group_id
       JOIN queue_group_challenges qgc ON qgc.queue_group_id = rqg.queue_group_id
       JOIN challenges c ON c.id = qgc.challenge_id AND c.is_test_account = false
       LEFT JOIN users u ON u.id = rqg.assigned_by
      WHERE rqg.room_id = $1
      ORDER BY c.title ASC, qgc.challenge_id ASC`,
    [roomId],
  );

  // H46: the members and outside judges of the company owning the room's
  // queue_group judge in this room; both are managed on the company.
  const judgeAssignments = await pool.query(
    `SELECT j.user_id, u.name, u.surname, u.email,
            j.added_at AS assigned_at, j.added_by AS assigned_by,
            qg.enterprise_id, rqg.queue_group_id,
            a.name AS assigned_by_name, a.surname AS assigned_by_surname, a.email AS assigned_by_email
       FROM room_queue_groups rqg
       JOIN queue_groups qg ON qg.id = rqg.queue_group_id
       JOIN enterprise_judge_links j ON j.enterprise_id = qg.enterprise_id
       JOIN users u ON u.id = j.user_id
          AND u.account_state = 'active' AND u.anonymized_at IS NULL
          AND u.is_test_account = false
       LEFT JOIN users a ON a.id = j.added_by
      WHERE rqg.room_id = $1
      ORDER BY u.name ASC NULLS LAST, u.surname ASC NULLS LAST, u.email ASC`,
    [roomId],
  );

  return {
    roomId,
    room,
    enterprise,
    queueGroup,
    challenges: challengeAssignments.rows,
    judges: judgeAssignments.rows,
  };
}

/**
 * Public TV snapshot (H41). The operational room projection intentionally
 * includes team membership, project links and cross-room diagnostics; venue
 * screens need only the room, challenge and visible team labels. Keep this
 * separately mapped so a new operational field cannot leak by accident.
 */
export async function publicRoomViews() {
  // Public TV is the real-venue projection. Synthetic and mixed room graphs
  // are omitted entirely rather than appearing as empty room shells after
  // `roomView` filters their queue contents.
  const { rows: rooms } = await pool.query<{ id: number }>(
    `SELECT id FROM rooms WHERE event_key = current_edition() ORDER BY id ASC`,
  );
  const markers = await queueRoomFixtureMarkers(
    pool,
    rooms.map((room) => Number(room.id)),
  );
  const realRoomIds = rooms
    .map((room) => Number(room.id))
    .filter((id) => markers.get(id) === false);
  const views = await roomViews(realRoomIds);
  const entry = (value: Record<string, unknown> | null) =>
    value
      ? {
          id: value.id,
          status: value.status,
          repo_id: value.repo_id,
          repo_name: value.repo_name,
          position: value.position,
          called_at: value.called_at,
          eta_minutes: value.eta_minutes,
        }
      : null;
  return views.map((view) => ({
    room: {
      id: view.room.id,
      name: view.room.name,
      location: view.room.location ?? null,
    },
    state: { is_paused: view.state?.is_paused ?? true },
    challenge: view.challenge
      ? {
          id: view.challenge.id,
          title: view.challenge.title,
          enterprise_name: view.challenge.enterprise_name,
          // H46: rooms cluster on the TV by the queue they serve, which is the
          // group — two rooms working a shared queue are one card even though
          // `id` names whichever member challenge came first.
          queue_group_id: view.challenge.queue_group_id,
        }
      : null,
    active: entry(view.active),
    called: view.called.map((value: Record<string, unknown>) => entry(value)),
    next: view.next.map((value: Record<string, unknown>) => entry(value)),
    // Preserve the public contract without exposing the operational reasons.
    crossRoomSkips: [],
  }));
}

/**
 * #997/H38: minutes per queue slot for each challenge, from queue_group_pace().
 * Every requested id gets a value; a challenge outside any group gets the
 * function's defaults.
 */
export async function minutesPerSlotByChallenge(
  challengeIds: number[],
  db: Queryable = pool,
): Promise<Map<number, number>> {
  if (challengeIds.length === 0) return new Map();
  const { rows } = await db.query(
    `SELECT ids.challenge_id, p.minutes_per_slot
       FROM unnest($1::int[]) AS ids(challenge_id)
       LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = ids.challenge_id
       CROSS JOIN LATERAL queue_group_pace(qgc.queue_group_id) p`,
    [challengeIds],
  );
  return new Map(rows.map((row) => [Number(row.challenge_id), Number(row.minutes_per_slot)]));
}

/** H38 ETA for an arbitrary set of waiting entries (queue_group_pace). */
async function withEtaMinutes<T extends { challenge_id: number; position: number | null }>(
  entries: T[],
): Promise<(T & { eta_minutes: number | null })[]> {
  const perSlotByChallengeId = await minutesPerSlotByChallenge([
    ...new Set(entries.map((entry) => entry.challenge_id)),
  ]);
  return entries.map((entry) => ({
    ...entry,
    eta_minutes:
      entry.position != null
        ? Math.round(entry.position * perSlotByChallengeId.get(entry.challenge_id)!)
        : null,
  }));
}

/**
 * H38/H55/H54: shared participant scope for both self-queue reads. The
 * authenticated user's persisted fixture marker selects repositories and
 * challenges; a queue group is usable only when every challenge it contains
 * carries that same marker. This keeps queue ordering and room projections
 * from crossing the real/synthetic boundary even when a stale graph is mixed.
 */
const participantQueueScopeSql = (userRef: string) => `
WITH viewer AS (
   SELECT is_test_account
     FROM users
    WHERE id = ${userRef} AND account_state = 'active' AND anonymized_at IS NULL
 ), my_repos AS (
   SELECT s.repo_id
     FROM submissions s
     JOIN users su ON su.id = s.user_id
     JOIN repos sr ON sr.id = s.repo_id
     CROSS JOIN viewer v
    WHERE s.user_id = ${userRef} AND s.status = 'active'
      AND sr.event_key = current_edition()
      AND su.account_state = 'active' AND su.anonymized_at IS NULL
      AND su.is_test_account = v.is_test_account
      AND sr.is_test_account = v.is_test_account
 ), enterprise_markers AS (
   SELECT s.enterprise_id, u.is_test_account AS marker
     FROM sponsors s
     JOIN users u ON u.id = s.user_id
   UNION ALL
   SELECT s.enterprise_id, c.is_test_account AS marker
     FROM sponsors s
     JOIN challenges c ON c.author = s.id
 ), visible_queue_groups AS (
   SELECT qgc.queue_group_id
     FROM queue_group_challenges qgc
     JOIN challenges group_challenge ON group_challenge.id = qgc.challenge_id
     JOIN queue_groups group_qg ON group_qg.id = qgc.queue_group_id
     LEFT JOIN enterprise_markers em ON em.enterprise_id = group_qg.enterprise_id
     CROSS JOIN viewer v
    WHERE group_qg.event_key = current_edition()
    GROUP BY qgc.queue_group_id, v.is_test_account
   HAVING bool_and(group_challenge.is_test_account = v.is_test_account)
      AND COUNT(em.marker) > 0
      AND bool_and(em.marker = v.is_test_account)
 ), room_markers AS (
   SELECT re.room_id, u.is_test_account AS marker
     FROM room_enterprises re
     JOIN sponsors s ON s.enterprise_id = re.enterprise_id
     JOIN users u ON u.id = s.user_id
   UNION ALL
   SELECT re.room_id, c.is_test_account AS marker
     FROM room_enterprises re
     JOIN sponsors s ON s.enterprise_id = re.enterprise_id
     JOIN challenges c ON c.author = s.id
   UNION ALL
   SELECT rqg.room_id, u.is_test_account AS marker
     FROM room_queue_groups rqg
     JOIN queue_groups qg ON qg.id = rqg.queue_group_id
     JOIN sponsors s ON s.enterprise_id = qg.enterprise_id
     JOIN users u ON u.id = s.user_id
   UNION ALL
   SELECT rqg.room_id, c.is_test_account AS marker
     FROM room_queue_groups rqg
     JOIN queue_groups qg ON qg.id = rqg.queue_group_id
     JOIN sponsors s ON s.enterprise_id = qg.enterprise_id
     JOIN challenges c ON c.author = s.id
   UNION ALL
   SELECT rqg.room_id, c.is_test_account AS marker
     FROM room_queue_groups rqg
     JOIN queue_group_challenges qgc ON qgc.queue_group_id = rqg.queue_group_id
     JOIN challenges c ON c.id = qgc.challenge_id
 UNION ALL
   -- A malformed cross-marker entry is excluded from the room marker; the
   -- entry itself is filtered below, while transition paths reject the graph.
   SELECT rqg.room_id, r.is_test_account AS marker
     FROM room_queue_groups rqg
     JOIN queue_group_challenges qgc ON qgc.queue_group_id = rqg.queue_group_id
     JOIN challenges c ON c.id = qgc.challenge_id
     JOIN queue_entries qe ON qe.challenge_id = qgc.challenge_id
     JOIN repos r ON r.id = qe.repo_id
    WHERE r.is_test_account = c.is_test_account
 ), room_graphs AS (
   SELECT room_id FROM room_enterprises
   UNION
   SELECT room_id FROM room_queue_groups
 ), room_scopes AS (
   SELECT r.id AS room_id,
          COUNT(rg.room_id) > 0 AS has_graph,
          COUNT(rm.marker) > 0 AS has_marker,
          COALESCE(bool_or(rm.marker IS TRUE), false) AS has_synthetic,
          COALESCE(bool_or(rm.marker IS FALSE), false) AS has_real
     FROM rooms r
     LEFT JOIN room_graphs rg ON rg.room_id = r.id
     LEFT JOIN room_markers rm ON rm.room_id = r.id
    WHERE r.event_key = current_edition()
    GROUP BY r.id
 ), visible_rooms AS (
   SELECT rs.room_id
     FROM room_scopes rs
     CROSS JOIN viewer v
    WHERE (NOT rs.has_graph)
       OR (rs.has_marker
           AND NOT (rs.has_synthetic AND rs.has_real)
           AND rs.has_synthetic = v.is_test_account)
 )`;

const hasMyQueueItemsSql = (userRef: string) => `${participantQueueScopeSql(userRef)}
     SELECT EXISTS (
       SELECT 1
         FROM queue_entries qe
         JOIN my_repos mr ON mr.repo_id = qe.repo_id
         JOIN repos r ON r.id = qe.repo_id
         JOIN challenges c ON c.id = qe.challenge_id
         JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
         JOIN visible_queue_groups vq ON vq.queue_group_id = qgc.queue_group_id
         CROSS JOIN viewer v
        WHERE qe.status NOT IN ('cancelled', 'disqualified')
          AND r.is_test_account = v.is_test_account
          AND c.is_test_account = v.is_test_account
     ) AS exists`;

/**
 * H55/nav: cheap existence check backing the "My queue" nav item — same repo
 * resolution and status filter as {@link myQueueStatus}, without the join.
 */
export async function hasMyQueueItems(userId: number, db: Queryable = pool): Promise<boolean> {
  const { rows } = await db.query(hasMyQueueItemsSql("$1"), [userId]);
  return rows[0].exists as boolean;
}

/** {@link hasMyQueueItems} for many users in one round trip. */
async function usersWithQueueItems(userIds: number[], db: Queryable): Promise<number[]> {
  const { rows } = await db.query<{ user_id: number }>(
    `SELECT u.user_id
       FROM unnest($1::int[]) AS u(user_id)
      CROSS JOIN LATERAL (${hasMyQueueItemsSql("u.user_id")}) h
      WHERE h.exists`,
    [userIds],
  );
  return rows.map((row) => row.user_id);
}

// H38: participants need to know WHERE to go. `called_room` is the concrete
// room the entry was actually assigned to (post call_next/manual_call).
//
// H46: `possible_rooms` is every room serving this challenge's QUEUE_GROUP,
// not just rooms historically tied to the challenge itself — a waiting team
// in a shared group can be called into any of the group's rooms, which is
// the point of the shared queue. Identical to the old room-per-challenge
// set for every 1:1 group. Once called, the frontend shows `called_room`.
// #544: rank and pace every relevant entry in one bounded, set-based read.
// `repo_occurrence` lets the window count each team once across a shared
// queue while preserving the historical rank of sibling entries. The
// participant projection collapses sibling challenge entries to one
// canonical entry per queue group; separate queues remain separate rows.
const queueStatusSql = (userRef: string) => `${participantQueueScopeSql(userRef)}, my_entries AS (
       SELECT DISTINCT ON (qe.repo_id, qgc.queue_group_id)
              qe.id, qe.challenge_id,
              qgc.queue_group_id AS queue_key
         FROM queue_entries qe
         JOIN my_repos mr ON mr.repo_id = qe.repo_id
         JOIN repos repo ON repo.id = qe.repo_id
         JOIN challenges challenge ON challenge.id = qe.challenge_id
         JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
         JOIN visible_queue_groups vq ON vq.queue_group_id = qgc.queue_group_id
         CROSS JOIN viewer v
        WHERE qe.status NOT IN ('cancelled', 'disqualified')
          AND repo.is_test_account = v.is_test_account
          AND challenge.is_test_account = v.is_test_account
        ORDER BY qe.repo_id, qgc.queue_group_id,
                 CASE qe.status
                   WHEN 'presenting' THEN 0 WHEN 'in_room' THEN 1 WHEN 'called' THEN 2
                   WHEN 'waiting' THEN 3 WHEN 'completed' THEN 4 ELSE 5 END,
                 qe.position ASC NULLS LAST, qe.id ASC
     ), waiting_order AS (
       SELECT qe.id, qe.repo_id, qe.position,
              qgc.queue_group_id AS queue_key,
              ROW_NUMBER() OVER (
                PARTITION BY qgc.queue_group_id, qe.repo_id
                ORDER BY qe.position ASC, qe.id ASC
              ) AS repo_occurrence
         FROM queue_entries qe
         JOIN repos repo ON repo.id = qe.repo_id
         JOIN challenges challenge ON challenge.id = qe.challenge_id
         JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
         JOIN visible_queue_groups vq ON vq.queue_group_id = qgc.queue_group_id
         CROSS JOIN viewer v
        WHERE qe.status = 'waiting'
          AND repo.is_test_account = v.is_test_account
          AND challenge.is_test_account = v.is_test_account
          AND qgc.queue_group_id IN (
            SELECT DISTINCT queue_key FROM my_entries
          )
          -- H38/H46: a sibling already called or judged consumes this team's
          -- shared-queue turn, just as in waitingQueueView/callNextForRoom.
          AND NOT EXISTS (
            SELECT 1 FROM queue_entries sibling
            JOIN queue_group_challenges sibling_group
              ON sibling_group.challenge_id = sibling.challenge_id
             AND sibling_group.queue_group_id = qgc.queue_group_id
            WHERE sibling.repo_id = qe.repo_id
              AND sibling.id <> qe.id
              AND sibling.status IN ('called', 'in_room', 'presenting', 'completed')
          )
     ), waiting_ranks AS (
       SELECT id,
              CASE WHEN position IS NULL THEN 1
                   ELSE SUM((repo_occurrence = 1)::int) OVER (
                     PARTITION BY queue_key
                     ORDER BY position ASC, id ASC
                     ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                   ) + CASE WHEN repo_occurrence = 1 THEN 0 ELSE 1 END
              END::int AS queue_rank
         FROM waiting_order
     ), queue_pace AS (
       SELECT mine.challenge_id, pace.minutes_per_slot
         FROM (SELECT DISTINCT challenge_id FROM my_entries) mine
         LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = mine.challenge_id
         CROSS JOIN LATERAL queue_group_pace(qgc.queue_group_id) pace
     )
     SELECT qe.*, ${QUEUE_GROUP_LABEL_SQL} AS challenge_title, r.name AS repo_name,
            ar.id AS called_room_id, ar.name AS called_room_name, ar.location AS called_room_location,
            wr.queue_rank,
            -- #966 Live Activity progress: every team in this queue (group),
            -- judged or still to go, counted like queue_rank (one per repo).
            CASE WHEN qe.status = 'waiting' THEN (
              SELECT COUNT(DISTINCT t.repo_id)
                FROM queue_entries t
                JOIN repos tr ON tr.id = t.repo_id
                JOIN challenges tc ON tc.id = t.challenge_id
                JOIN queue_group_challenges tg ON tg.challenge_id = t.challenge_id
               WHERE tg.queue_group_id = mine.queue_key
                 AND t.status NOT IN ('cancelled', 'disqualified')
                 AND tr.is_test_account = v.is_test_account
                 AND tc.is_test_account = v.is_test_account
            ) END::int AS queue_total,
            -- #966: other teams called to the same room earlier and still not in it.
            CASE WHEN qe.status = 'called' AND qe.assigned_room_id IS NOT NULL THEN (
              SELECT COUNT(DISTINCT o.repo_id)
                FROM queue_entries o
                JOIN repos orp ON orp.id = o.repo_id
                JOIN challenges oc ON oc.id = o.challenge_id
               WHERE o.assigned_room_id = qe.assigned_room_id
                 AND o.status = 'called'
                 AND o.repo_id <> qe.repo_id
                 AND (o.called_at, o.id) < (qe.called_at, qe.id)
                 AND orp.is_test_account = v.is_test_account
                 AND oc.is_test_account = v.is_test_account
            ) END::int AS called_ahead,
            qp.minutes_per_slot,
            COALESCE(
              (SELECT jsonb_agg(
                        jsonb_build_object('id', rm.id, 'name', rm.name, 'location', rm.location)
                        ORDER BY rm.name ASC
                      )
                 FROM queue_group_challenges self
                 JOIN visible_queue_groups vq ON vq.queue_group_id = self.queue_group_id
                 JOIN room_queue_groups rqg ON rqg.queue_group_id = self.queue_group_id
                 JOIN visible_rooms vr ON vr.room_id = rqg.room_id
                 JOIN rooms rm ON rm.id = rqg.room_id
                WHERE self.challenge_id = qe.challenge_id),
              '[]'::jsonb
            ) AS possible_rooms
       FROM queue_entries qe
      JOIN challenges c ON c.id = qe.challenge_id
      ${QUEUE_GROUP_LABEL_JOIN}
      JOIN repos r ON r.id = qe.repo_id
      JOIN my_entries mine ON mine.id = qe.id
      JOIN viewer v ON v.is_test_account = r.is_test_account
      LEFT JOIN room_queue_groups called_rqg
        ON called_rqg.room_id = qe.assigned_room_id
       AND called_rqg.queue_group_id = qgc_label.queue_group_id
      LEFT JOIN visible_rooms called_vr ON called_vr.room_id = called_rqg.room_id
      LEFT JOIN rooms ar ON ar.id = called_vr.room_id
      LEFT JOIN waiting_ranks wr ON wr.id = qe.id
      LEFT JOIN queue_pace qp ON qp.challenge_id = qe.challenge_id
      WHERE qe.status NOT IN ('cancelled', 'disqualified')
        AND c.is_test_account = v.is_test_account
        AND EXISTS (
          SELECT 1 FROM visible_queue_groups vq
           WHERE vq.queue_group_id = qgc_label.queue_group_id
        )
      ORDER BY r.name ASC, challenge_title ASC, qe.id ASC`;

type QueueStatusSqlRow = {
  id: number;
  challenge_id: number;
  challenge_title: string;
  repo_id: number;
  repo_name: string;
  status: string;
  position: number | null;
  called_at: string | null;
  called_room_id: number | null;
  called_room_name: string | null;
  called_room_location: string | null;
  possible_rooms: { id: number; name: string; location: string | null }[];
  queue_rank: number | null;
  queue_total: number | null;
  called_ahead: number | null;
  minutes_per_slot: string | number;
};

function queueStatusRow(e: QueueStatusSqlRow) {
  let position: number | null = null;
  let etaMinutes: number | null = null;
  if (e.status === "waiting") {
    const rank = Number(e.queue_rank);
    position = rank;
    etaMinutes = Math.round(rank * Number(e.minutes_per_slot));
  }
  return {
    entryId: e.id,
    challengeId: e.challenge_id,
    challengeTitle: e.challenge_title,
    repoId: e.repo_id,
    repoName: e.repo_name,
    status: e.status,
    position,
    etaMinutes,
    // Teams in this queue, judged or not; set only while waiting (#966).
    queueTotal: e.status === "waiting" ? e.queue_total : null,
    // Teams called earlier to the same room, not yet in it; set only while called (#966).
    calledAhead: e.status === "called" ? e.called_ahead : null,
    calledAt: e.called_at,
    // Concrete room once called; null while still waiting.
    room: e.called_room_id
      ? { id: e.called_room_id, name: e.called_room_name, location: e.called_room_location }
      : null,
    // Every room that could judge this challenge (multi-room challenges
    // share one logical queue across several rooms) — the frontend shows
    // this list while waiting and switches to `room` once called.
    rooms: e.possible_rooms,
  };
}

/** H38: one current status/position/ETA row per queue for each repo. */
export async function myQueueStatus(userId: number) {
  return (await myQueueStatusMany([userId])).get(userId) ?? [];
}

/**
 * {@link myQueueStatus} for many users in one round trip: the per-user SQL
 * runs as a LATERAL over `userIds`, so each user keeps their own fixture
 * marker, scope and row order. Every requested id has an entry.
 */
export async function myQueueStatusMany(userIds: number[]) {
  const byUser = new Map<number, ReturnType<typeof queueStatusRow>[]>(
    userIds.map((id) => [id, []]),
  );
  if (byUser.size > 0) {
    const { rows } = await pool.query<QueueStatusSqlRow & { batch_user_id: number }>(
      `SELECT u.user_id AS batch_user_id, q.*
         FROM unnest($1::int[]) AS u(user_id)
        CROSS JOIN LATERAL (${queueStatusSql("u.user_id")}) q`,
      [[...byUser.keys()]],
    );
    for (const row of rows) byUser.get(row.batch_user_id)?.push(queueStatusRow(row));
  }
  return byUser;
}

/**
 * #966: statuses for many participants; users without queue entries are
 * skipped after one batched existence check, like the per-user pre-check.
 */
export async function participantQueueStatusesMany(userIds: number[], db: Queryable = pool) {
  const withItems = await myQueueStatusMany(
    userIds.length === 0 ? [] : await usersWithQueueItems([...new Set(userIds)], db),
  );
  return new Map(userIds.map((id) => [id, withItems.get(id) ?? []]));
}

/**
 * H39: desired minutes/team vs remaining schedule time vs pending count.
 *
 * The track's presentation time (`target_seconds_per_team`, the strictest one
 * in a merged group) is squeezed when the remaining judging window can't fit
 * every pending team, accounting for every room sharing this queue (N rooms
 * means N× the throughput for the same remaining time).
 */
export async function roomPace(
  roomId: number,
  requestedChallengeId?: number,
  db: Queryable = pool,
  fixtureMarker = false,
  startingEntryId?: number,
) {
  const { settings, primaryChallengeId, challengeIds } = await loadRoomTrack(
    db,
    roomId,
    requestedChallengeId,
    fixtureMarker,
  );
  const inputs = await loadPaceInputs(db, challengeIds, primaryChallengeId, fixtureMarker);
  const { timing } = inputs;
  const roomCount = Math.max(1, Number(timing.active_rooms));
  const targetMinutes = Number(timing.target_minutes);
  const estimatedCycleMinutes = Number(timing.estimated_cycle_minutes);
  const samples = Number(timing.sample_count);
  const estimatedPresentationMinutes =
    (5 * targetMinutes + samples * Number(timing.observed_presentation_minutes ?? targetMinutes)) /
    (5 + samples);
  const preparationMinutes = estimatedCycleMinutes - estimatedPresentationMinutes;
  const now = Date.now();
  const activeMinutes = inputs.activeEntries.map((entry) =>
    activeEntryMinutes(entry, {
      now,
      estimatedPresentationMinutes,
      preparationMinutes,
      startingEntryId,
    }),
  );
  const remainingMinutes = settings.schedule_end_at
    ? Math.max(0, (new Date(settings.schedule_end_at).getTime() - now) / 60_000)
    : null;
  const pace = paceFigures({
    pendingCount: inputs.pendingCount,
    activeMinutes,
    estimatedCycleMinutes,
    preparationMinutes,
    roomCount,
    remainingMinutes,
    targetMinutes,
  });

  return {
    roomId,
    desiredMinutesPerTeam: targetMinutes,
    judgingClosesAt: settings.schedule_end_at,
    estimatedFinishAt:
      inputs.pendingCount > 0 || inputs.activeEntries.length > 0
        ? new Date(now + pace.requiredMinutes * 60000).toISOString()
        : null,
    exceedsJudgingClose: pace.insufficientTime,
    estimatedCycleMinutes,
    preparationMinutes,
    configuredPreparationSeconds: inputs.configuredPreparationSeconds,
    configuredPresentationSeconds: inputs.configuredPresentationSeconds,
    timingSampleCount: samples,
    observedPresentationMinutes: nullableNumber(timing.observed_presentation_minutes),
    observedPreparationMinutes: nullableNumber(timing.observed_preparation_minutes),
    roomCount,
    pendingCount: inputs.pendingCount,
    remainingMinutes,
    requiredMinutes: pace.requiredMinutes,
    insufficientTime: pace.insufficientTime,
    suggestedMinutesPerTeam: pace.suggestedMinutesPerTeam,
    effectiveMinutesPerTeam: pace.effectiveMinutesPerTeam,
    autoAdjusted: pace.autoAdjusted,
    // H34/#203: operator-configured called-too-long warning threshold,
    // replacing the frontend's temporary max(10, 2x desired) fallback.
    calledTooLongThresholdMinutes: settings.called_too_long_threshold_minutes,
  };
}

function nullableNumber(value: unknown): number | null {
  return value == null ? null : Number(value);
}

/** The room, queue settings and the track (challenge group) the room is serving right now. */
async function loadRoomTrack(
  db: Queryable,
  roomId: number,
  requestedChallengeId: number | undefined,
  fixtureMarker: boolean,
) {
  // Independent reads run concurrently because all current callers use the
  // pool, which assigns each query its own client.
  const [roomState, settingsRes, primaryRes] = await Promise.all([
    db.query(`SELECT 1 FROM room_queue_state WHERE room_id = $1`, [roomId]),
    db.query(`SELECT * FROM queue_settings WHERE id = 1`),
    // H29/H46: the track whose queue_group the room is serving right now.
    db.query(
      `SELECT qgc.challenge_id::int AS id
         FROM room_queue_groups rqg
         JOIN queue_group_challenges qgc ON qgc.queue_group_id = rqg.queue_group_id
         JOIN challenges c ON c.id = qgc.challenge_id AND c.is_test_account = $3
         WHERE rqg.room_id = $1 AND ($2::int IS NULL OR qgc.challenge_id=$2)
         ORDER BY EXISTS(SELECT 1 FROM queue_entries active JOIN queue_group_challenges ag ON ag.challenge_id=active.challenge_id WHERE ag.queue_group_id=rqg.queue_group_id AND active.assigned_room_id=$1 AND active.status IN ('in_room','presenting')) DESC,qgc.challenge_id ASC
         LIMIT 1`,
      [roomId, requestedChallengeId ?? null, fixtureMarker],
    ),
  ]);
  if (!roomState.rowCount) throw new NotFoundError("Room not found", { roomId });
  const primaryChallengeId = (primaryRes.rows[0] as { id: number } | undefined)?.id;
  if (requestedChallengeId && primaryChallengeId === undefined)
    throw new NotFoundError("This room does not judge the requested track");
  const challengeIds =
    primaryChallengeId === undefined
      ? []
      : (
          await db.query(
            `SELECT sibling.challenge_id FROM queue_group_challenges anchor JOIN queue_group_challenges sibling ON sibling.queue_group_id=anchor.queue_group_id WHERE anchor.challenge_id=$1`,
            [primaryChallengeId],
          )
        ).rows.map((r) => Number(r.challenge_id));
  return { settings: settingsRes.rows[0], primaryChallengeId, challengeIds };
}

/**
 * pendingCount: distinct teams, not rows: a repo merged across two of the
 * group's challenges is one team still to be judged (the "call once" view).
 * timing: #997/H38 queue_group_pace() is the one pace source. Every active
 * room working the same queue_group splits the pending teams between them —
 * more rooms means more time/team fits in the same remaining window. A
 * room that serves no queue reads the function's defaults (NULL group).
 */
async function loadPaceInputs(
  db: Queryable,
  challengeIds: number[],
  primaryChallengeId: number | undefined,
  fixtureMarker: boolean,
) {
  const hasChallenges = challengeIds.length > 0;
  const [pendingRes, timingRes, challengeSettingsRes, activeRes] = await Promise.all([
    hasChallenges
      ? db.query(
          `SELECT COUNT(DISTINCT repo_id)::int AS n FROM queue_entries
            WHERE challenge_id = ANY($1) AND status IN ('waiting', 'called')
              AND repo_id IN (SELECT pe.repo_id FROM project_eligibility pe JOIN repos project ON project.id=pe.repo_id WHERE project.is_test_account = $2 AND pe.eligible)`,
          [challengeIds, fixtureMarker],
        )
      : null,
    db.query(
      `SELECT p.* FROM (SELECT $1::int AS challenge_id) anchor
         LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = anchor.challenge_id
         CROSS JOIN LATERAL queue_group_pace(qgc.queue_group_id) p`,
      [primaryChallengeId ?? null],
    ),
    // The track's configured allowance (H32), same max-over-group rule as
    // queue_group_pace, and the longest a presentation may run, as `start`
    // computes it for the entry.
    hasChallenges
      ? db.query(
          `SELECT COALESCE(max(preparation_seconds), 120) AS preparation_seconds,
                  min(target_seconds_per_team)::int AS presentation_seconds
             FROM challenges WHERE id = ANY($1)`,
          [challengeIds],
        )
      : null,
    hasChallenges
      ? db.query(
          `SELECT DISTINCT ON(repo_id) id,status,presentation_started_at,presentation_paused_at,presentation_paused_seconds,room_entered_at,called_at FROM queue_entries WHERE challenge_id=ANY($1::int[]) AND status IN ('in_room','presenting') ORDER BY repo_id,presentation_started_at DESC NULLS LAST`,
          [challengeIds],
        )
      : null,
  ]);
  return {
    pendingCount: pendingRes ? (pendingRes.rows[0].n as number) : 0,
    timing: timingRes.rows[0],
    configuredPreparationSeconds: challengeSettingsRes
      ? Number(challengeSettingsRes.rows[0].preparation_seconds)
      : 120,
    configuredPresentationSeconds: challengeSettingsRes
      ? (challengeSettingsRes.rows[0]?.presentation_seconds ?? null)
      : null,
    activeEntries: (activeRes ? activeRes.rows : []) as ActivePaceEntry[],
  };
}

interface ActivePaceEntry {
  id: number;
  status: string;
  presentation_started_at: Date | null;
  presentation_paused_at: Date | null;
  presentation_paused_seconds: number | string;
  room_entered_at: Date | null;
  called_at: Date | null;
}

/** Minutes of room time one in-room or presenting team still occupies. */
function activeEntryMinutes(
  entry: ActivePaceEntry,
  ctx: {
    now: number;
    estimatedPresentationMinutes: number;
    preparationMinutes: number;
    startingEntryId?: number;
  },
): number {
  // #926: the entry being started has finished preparing; only its own
  // presentation still occupies the room.
  if (entry.id === ctx.startingEntryId) return ctx.estimatedPresentationMinutes;
  if (entry.status === "presenting") {
    const elapsed = entry.presentation_started_at
      ? Math.max(
          0,
          ((entry.presentation_paused_at
            ? new Date(entry.presentation_paused_at).getTime()
            : ctx.now) -
            new Date(entry.presentation_started_at).getTime() -
            Number(entry.presentation_paused_seconds) * 1000) /
            60000,
        )
      : 0;
    return Math.max(0, ctx.estimatedPresentationMinutes - elapsed);
  }
  const entered = entry.room_entered_at ?? entry.called_at;
  const elapsed = entered ? Math.max(0, (ctx.now - new Date(entered).getTime()) / 60000) : 0;
  return ctx.estimatedPresentationMinutes + Math.max(0, ctx.preparationMinutes - elapsed);
}

/**
 * H39: honor the judging end time. When the desired pace won't fit every
 * pending team before schedule_end_at, the effective time per team is
 * squeezed down to what would fit. The learned finish estimate can still
 * exceed the close while judges adapt to that goal. Never
 * stretches beyond the configured time.
 *
 * This is ADVISORY ONLY: `effectiveMinutesPerTeam` is the target the judge's
 * timer counts down from. Going over it never auto-closes or force-ends an
 * evaluation — the frontend just recolors the timer as an over-time cue.
 * Nothing server-side ends a judging session on a clock.
 */
function paceFigures(input: {
  pendingCount: number;
  activeMinutes: number[];
  estimatedCycleMinutes: number;
  preparationMinutes: number;
  roomCount: number;
  remainingMinutes: number | null;
  targetMinutes: number;
}) {
  const { pendingCount, activeMinutes, roomCount, remainingMinutes } = input;
  const activeWork = activeMinutes.reduce((total, minutes) => total + minutes, 0);
  const requiredMinutes = Math.max(
    (pendingCount * input.estimatedCycleMinutes + activeWork) / roomCount,
    ...activeMinutes,
    0,
  );
  const insufficientTime = remainingMinutes !== null && requiredMinutes > remainingMinutes;
  const suggestedMinutesPerTeam =
    remainingMinutes !== null && pendingCount > 0
      ? Math.max(
          0,
          (remainingMinutes * roomCount - activeWork) / pendingCount - input.preparationMinutes,
        )
      : null;
  const autoAdjusted = insufficientTime && suggestedMinutesPerTeam !== null;
  const effectiveMinutesPerTeam = autoAdjusted
    ? Math.min(input.targetMinutes, suggestedMinutesPerTeam as number)
    : input.targetMinutes;
  return {
    requiredMinutes,
    insufficientTime,
    suggestedMinutesPerTeam,
    autoAdjusted,
    effectiveMinutesPerTeam,
  };
}

/**
 * Every challenge queue this repo is (or was) part of — a project can submit
 * to several challenges, each with its own `queue_entries` row, so the
 * judging card's "current challenge" label understates it. Canceled entries
 * are excluded (never actually queued); disqualified/completed ones stay so
 * the judge sees the project's full standing across challenges.
 */
export async function repoChallenges(repoId: number) {
  const { rows } = await pool.query(
    `WITH repo_members AS (${REPO_MEMBER_RELATION_SQL}),
     -- Repos sharing a member with this one, resolved once for the queried
     -- repo before joining entries (H30 shared-member relation).
     member_repos AS (
       SELECT DISTINCT active.repo_id
         FROM repo_members candidate
         JOIN repo_members active ON active.user_id = candidate.user_id
        WHERE candidate.repo_id = $1
       UNION
       SELECT $1::int
     )
     SELECT qe.id AS entry_id, qe.repo_id, qe.challenge_id AS id, c.title, qe.status,
            CASE WHEN qe.status = 'waiting' THEN (
              -- Teams ahead of entering the waiting room (ordering.ts): a
              -- rank over waiting entries only, deduped by repo, in this
              -- entry's queue_group. Counts each other repo's earliest
              -- waiting occurrence, plus this entry itself.
              SELECT COUNT(*)::int
                FROM queue_entries oe
                JOIN queue_group_challenges oqgc ON oqgc.challenge_id = oe.challenge_id
               WHERE oqgc.queue_group_id = qgc.queue_group_id
                 AND oe.status = 'waiting'
                 AND (oe.position, oe.id) <= (qe.position, qe.id)
                 AND NOT EXISTS (
                   SELECT 1
                     FROM queue_entries earlier
                     JOIN queue_group_challenges eqgc ON eqgc.challenge_id = earlier.challenge_id
                    WHERE eqgc.queue_group_id = oqgc.queue_group_id
                      AND earlier.repo_id = oe.repo_id
                      AND earlier.status = 'waiting'
                      AND (earlier.position, earlier.id) < (oe.position, oe.id)
                 )
            ) ELSE NULL END AS position,
            qe.called_at, qe.call_count,
            qgc.queue_group_id, qg.display_name AS queue_name,
            qe.assigned_room_id AS room_id, r.name AS room_name,
            COALESCE(
              (SELECT jsonb_agg(jsonb_build_object('id', rm.id, 'name', rm.name) ORDER BY rm.name ASC)
                 FROM queue_group_challenges self
                 JOIN room_queue_groups rqg ON rqg.queue_group_id = self.queue_group_id
                 JOIN rooms rm ON rm.id = rqg.room_id
                WHERE self.challenge_id = qe.challenge_id),
              '[]'::jsonb
            ) AS judging_rooms,
            busy.room_id AS busy_room_id, busy.room_name AS busy_room_name,
            busy.status AS busy_status,
            -- H30/H38: an ineligible project is never called (#931).
            COALESCE(prs.eligible, true) AS eligible,
            pace.minutes_per_slot
       FROM queue_entries qe
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = false
       JOIN repos repo ON repo.id = qe.repo_id AND repo.is_test_account = false
       LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
       CROSS JOIN LATERAL queue_group_pace(qgc.queue_group_id) pace
       LEFT JOIN queue_groups qg ON qg.id = qgc.queue_group_id
       LEFT JOIN rooms r ON r.id = qe.assigned_room_id
       LEFT JOIN project_eligibility prs ON prs.repo_id = qe.repo_id
       -- H30/#931: where a member of this team is occupied elsewhere, using
       -- the guard's shared-member relation and fixture filter. Evaluation
       -- (in_room/presenting) blocks moves; a called team only blocks calls.
       -- Finished entries take no further action, so they carry no warning.
       LEFT JOIN LATERAL (
         SELECT br.id AS room_id, br.name AS room_name, bqe.status
           FROM queue_entries bqe
           JOIN member_repos mr ON mr.repo_id = bqe.repo_id
           JOIN rooms br ON br.id = bqe.assigned_room_id
           JOIN repos brepo ON brepo.id = bqe.repo_id AND brepo.is_test_account = false
           JOIN challenges bc ON bc.id = bqe.challenge_id AND bc.is_test_account = false
          WHERE bqe.status IN ('called', 'in_room', 'presenting')
            AND bqe.id <> qe.id
          ORDER BY (bqe.status = 'called'), bqe.id
          LIMIT 1
       ) busy ON qe.status NOT IN ('completed', 'disqualified')
      WHERE qe.repo_id = $1 AND qe.status != 'cancelled'
      ORDER BY qg.display_name ASC NULLS LAST, c.title ASC`,
    [repoId],
  );
  return rows.map(
    ({
      minutes_per_slot,
      ...row
    }: {
      entry_id: number;
      repo_id: number;
      id: number;
      title: string;
      status: string;
      position: number | null;
      called_at: string | null;
      call_count: number;
      minutes_per_slot: string;
    }) => ({
      ...row,
      eta_minutes:
        row.status === "waiting" && row.position != null
          ? Math.round(Number(row.position) * Number(minutes_per_slot))
          : null,
    }),
  );
}

export async function entryHistory(entryId: number, actorId?: number) {
  const fixtureMarker =
    actorId == null ? false : await assertQueueEntryScope(pool, actorId, entryId);
  // An entry of another edition answers 404, like one that does not exist.
  const inEdition = await pool.query(
    `SELECT 1 FROM queue_entries WHERE id = $1 AND event_key = current_edition()`,
    [entryId],
  );
  if (inEdition.rowCount === 0) throw new NotFoundError("Queue entry not found", { entryId });
  const { rows } = await pool.query(
    `SELECT h.*, u.name AS actor_name, u.surname AS actor_surname
       FROM queue_history h
       JOIN queue_entries qe ON qe.id = h.queue_entry_id
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
       JOIN repos repo ON repo.id = qe.repo_id AND repo.is_test_account = $2
       LEFT JOIN users u
         ON u.id = h.actor_id
        AND u.is_test_account = $2
      WHERE h.queue_entry_id = $1
      ORDER BY h.created_at ASC`,
    [entryId, fixtureMarker],
  );
  return rows;
}
