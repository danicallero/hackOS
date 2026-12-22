import type { LocalizedRoom } from "@hackos/shared/localized-text";
import type { I18nText } from "@hackos/shared/questions";
import { pool, type Queryable } from "../../db/pool.js";
import { NotFoundError } from "../../runtime/errors.js";
import { queueRoomFixtureMarkers } from "./broadcast.js";
import { assertQueueChallengeReadScope, assertQueueEntryScope } from "./fixture-scope.js";
import { QUEUE_GROUP_LABEL_JOIN, QUEUE_GROUP_LABEL_SQL } from "./groups.js";
import { REPO_MEMBER_RELATION_SQL } from "./membership.js";
import { roomTextsOf } from "./room-texts.js";
import type { QueueEntryRow } from "./types.js";

const QUEUE_ENTRY_SELECT = `qe.*, r.name AS repo_name, r.description AS repo_description,
 r.github_url AS repo_github_url,r.demo_url AS repo_demo_url,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('userId',u.id,'email',u.email,'name',u.name,'surname',u.surname,'image',CASE WHEN u.photo_key IS NOT NULL THEN '/api/users/'||u.id||'/photo?v='||left(regexp_replace(u.photo_key,'^.*/',''),12) END,'source','native','matchType','manual') ORDER BY u.name,u.id)
 FROM submissions s JOIN users u ON u.id=s.user_id
 WHERE s.repo_id=qe.repo_id AND s.status='active' AND u.account_state='active' AND u.anonymized_at IS NULL AND u.is_test_account=r.is_test_account),'[]'::jsonb) AS repo_members`;

/**
 * H29, H41, H46: a solo group's name follows its challenge's title; a merged group has its
 * own name and judging form. `id` stays a member challenge id the judging panel and TV key
 * off.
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

type WaitingQueueEntry = QueueEntryRow & { queued_challenge_ids: number[] } & Record<
    string,
    unknown
  >;

/**
 * H46 "call once": a repo queued for several of the group's challenges is ONE line item at
 * its best position. Deduped at read time only; `queue_entries` keeps one row per
 * (challenge, repo).
 */
async function waitingQueueViews(challengeSets: number[][]) {
  const result: WaitingQueueEntry[][] = challengeSets.map(() => []);
  const keys: number[] = [];
  const ids: number[] = [];
  challengeSets.forEach((set, key) => {
    for (const id of set) {
      keys.push(key);
      ids.push(id);
    }
  });
  if (ids.length === 0) return result;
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
          -- H46 "call once", the same filter callNextForRoom applies.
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
  // Rows are the deduped waiting set in queue order, so the index is the displayed rank
  // (ordering.ts).
  for (const { set_key, ...row } of rows) {
    const bucket = result[Number(set_key)] ?? [];
    bucket.push({ ...row, position: bucket.length + 1 });
  }
  return result;
}

/**
 * H46: the queue-keyed read, needed because `roomView` cannot show a queue no room serves
 * and would show a queue served by two rooms twice.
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

  // One line per team, taking the entry furthest along so a team in a room never shows as
  // waiting.
  const { rows: entries } = await pool.query(
    `SELECT * FROM (
       SELECT DISTINCT ON (qe.repo_id)
              qe.id, qe.repo_id, qe.challenge_id, qe.status, qe.position,
              qe.called_at, qe.assigned_room_id,
              r.name AS repo_name,
              rm.name AS room_name, rm.name_i18n AS room_name_i18n,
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

  // `entries` is ordered active first, then waiting by position, so a running count is the
  // rank (ordering.ts).
  let waitingRank = 0;
  const ranked = entries.map((entry) => {
    if (entry.status !== "waiting") return { ...entry, position: null };
    waitingRank += 1;
    return { ...entry, position: waitingRank };
  });

  return { group, challenges, entries: ranked };
}

/** H40 */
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

  // Challenge-wide because rooms judging one challenge share a logical queue.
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
 * H41. `includeCrossRoomSkips` (#203) names other teams and rooms, so only the
 * authenticated operator/judge route may pass it, never the public TV feed.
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
  // `called` teams are past the waiting room: never show their stored ordering value.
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

/** Rooms that do not exist are omitted; results follow the order of `roomIds`. */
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

  // H29, H41, H46
  const labelByRoom = await roomQueueLabels(present);
  const nextByRoom = await waitingQueueByRoom(present, challengeIdsByRoom);

  // H30, #203: explains why a waiting team was not called into this room, without mutating.
  const skipsByRoom = opts.includeCrossRoomSkips
    ? await crossRoomSkipReasons(
        present.map((roomId) => ({
          roomId,
          entries: nextByRoom.get(roomId) ?? [],
        })),
      )
    : new Map<number, CrossRoomSkip[]>();

  return present.map((roomId) => ({
    room: roomById.get(roomId) as Record<string, unknown> & LocalizedRoom & { id: number },
    state: (stateByRoom.get(roomId) ?? undefined) as { is_paused?: boolean } | undefined,
    challenge: labelByRoom.get(roomId) ?? null,
    active: activeByRoom.get(roomId) ?? null,
    called: calledByRoom.get(roomId) ?? [],
    next: nextByRoom.get(roomId) ?? [],
    crossRoomSkips: skipsByRoom.get(roomId) ?? [],
  }));
}

type WaitingRow = { id: number; repo_id: number; challenge_id: number; position: number | null };

export type CrossRoomSkip =
  | {
      entryId: number;
      position: number | null;
      reason: "busy_member";
      blockingRoomId: number;
      blockingRoomName: string;
      blockingRoomNameI18n: I18nText | null;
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
 * H30, H38: mirrors `isRepoIneligibleForJudging` and `findBusyMemberEntry` (guard.ts)
 * without the advisory lock; informational only, never used to decide a transition. Never
 * leaks which member is shared.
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
  const { rows } = await pool.query(
    `WITH repo_members AS (${REPO_MEMBER_RELATION_SQL}),
          pairs AS (
            SELECT room_id, entry_id FROM unnest($1::int[], $2::int[]) AS t(room_id, entry_id)
          )
     SELECT DISTINCT ON (p.room_id, qe.id)
            p.room_id,
            qe.id AS entry_id,
            br.id AS blocking_room_id, br.name AS blocking_room_name,
            br.name_i18n AS blocking_room_name_i18n,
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
        blocking_room_name_i18n: I18nText | null;
        blocking_status: string;
        blocking_team_name: string;
      }[]
    ).map((r) => [`${r.room_id}:${r.entry_id}`, r]),
  );
  // H30: a skip never reorders the queue.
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
            blockingRoomNameI18n: r.blocking_room_name_i18n,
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

/** H46 */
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

  // H46: the owning company's members and outside judges.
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

/** H41: mapped field by field so a new operational field cannot leak to the public screens. */
export async function publicRoomViews() {
  // Synthetic and mixed room graphs are omitted entirely rather than shown as empty rooms.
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
      ...roomTextsOf(view.room),
    },
    state: { is_paused: view.state?.is_paused ?? true },
    challenge: view.challenge
      ? {
          id: view.challenge.id,
          title: view.challenge.title,
          enterprise_name: view.challenge.enterprise_name,
          // H46: the TV clusters rooms by queue group.
          queue_group_id: view.challenge.queue_group_id,
        }
      : null,
    active: entry(view.active),
    called: view.called.map((value: Record<string, unknown>) => entry(value)),
    next: view.next.map((value: Record<string, unknown>) => entry(value)),
    crossRoomSkips: [],
  }));
}

/** #997, H38: a challenge outside any group gets queue_group_pace()'s defaults. */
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

/** H38 */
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
 * H38, H54, H55: a queue group is usable only when every challenge in it carries the
 * user's fixture marker, so a mixed graph never crosses the real/synthetic boundary.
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

/** H55 */
export async function hasMyQueueItems(userId: number, db: Queryable = pool): Promise<boolean> {
  const { rows } = await db.query(hasMyQueueItemsSql("$1"), [userId]);
  return rows[0].exists as boolean;
}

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

// H38: `called_room` is the room the entry was assigned to. H46: `possible_rooms` is
// every room serving the queue group, since a waiting team can be called into any of them.
// #544: `repo_occurrence` counts each team once across a shared queue, and sibling entries
// collapse to one row per queue group.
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
            ar.name_i18n AS called_room_name_i18n, ar.location_i18n AS called_room_location_i18n,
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
            -- #966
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
                        jsonb_build_object('id', rm.id, 'name', rm.name, 'name_i18n', rm.name_i18n,
                                           'location', rm.location, 'location_i18n', rm.location_i18n)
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

type QueueRoom = ReturnType<typeof roomTextsOf> & { id: number };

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
  called_room_name_i18n: I18nText | null;
  called_room_location: string | null;
  called_room_location_i18n: I18nText | null;
  possible_rooms: QueueRoom[];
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
    // #966
    queueTotal: e.status === "waiting" ? e.queue_total : null,
    // #966
    calledAhead: e.status === "called" ? e.called_ahead : null,
    calledAt: e.called_at,
    room: e.called_room_id
      ? {
          id: e.called_room_id,
          name: e.called_room_name ?? "",
          name_i18n: e.called_room_name_i18n,
          location: e.called_room_location,
          location_i18n: e.called_room_location_i18n,
        }
      : null,
    rooms: e.possible_rooms,
  };
}

/** H38 */
export async function myQueueStatus(userId: number) {
  return (await myQueueStatusMany([userId])).get(userId) ?? [];
}

/** LATERAL over `userIds` so each user keeps their own marker, scope and order. */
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

/** #966 */
export async function participantQueueStatusesMany(userIds: number[], db: Queryable = pool) {
  const withItems = await myQueueStatusMany(
    userIds.length === 0 ? [] : await usersWithQueueItems([...new Set(userIds)], db),
  );
  return new Map(userIds.map((id) => [id, withItems.get(id) ?? []]));
}

/** H39: N rooms sharing a queue means N times the throughput for the remaining time. */
export async function roomPace(
  roomId: number,
  requestedChallengeId?: number,
  fixtureMarker = false,
  startingEntryId?: number,
) {
  const { settings, primaryChallengeId, challengeIds } = await loadRoomTrack(
    roomId,
    requestedChallengeId,
    fixtureMarker,
  );
  const inputs = await loadPaceInputs(pool, challengeIds, primaryChallengeId, fixtureMarker);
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
    // H34, #203
    calledTooLongThresholdMinutes: settings.called_too_long_threshold_minutes,
  };
}

function nullableNumber(value: unknown): number | null {
  return value == null ? null : Number(value);
}

async function loadRoomTrack(
  roomId: number,
  requestedChallengeId: number | undefined,
  fixtureMarker: boolean,
) {
  const [roomState, settingsRes, primaryRes] = await Promise.all([
    pool.query(`SELECT 1 FROM room_queue_state WHERE room_id = $1`, [roomId]),
    pool.query(`SELECT * FROM queue_settings WHERE id = 1`),
    // H29, H46
    pool.query(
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
          await pool.query(
            `SELECT sibling.challenge_id FROM queue_group_challenges anchor JOIN queue_group_challenges sibling ON sibling.queue_group_id=anchor.queue_group_id WHERE anchor.challenge_id=$1`,
            [primaryChallengeId],
          )
        ).rows.map((r) => Number(r.challenge_id));
  return { settings: settingsRes.rows[0], primaryChallengeId, challengeIds };
}

/**
 * #997, H38: queue_group_pace() is the one pace source. pendingCount counts distinct teams,
 * not rows.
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
    // H32: same max-over-group rule as queue_group_pace.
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

function activeEntryMinutes(
  entry: ActivePaceEntry,
  ctx: {
    now: number;
    estimatedPresentationMinutes: number;
    preparationMinutes: number;
    startingEntryId?: number;
  },
): number {
  // #926: the entry being started has finished preparing.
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
 * H39: squeezes time per team to fit before schedule_end_at, never stretching beyond the
 * configured time. ADVISORY ONLY: nothing ends a judging session on a clock.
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

/** Canceled entries are excluded because they were never queued. */
export async function repoChallenges(repoId: number) {
  const { rows } = await pool.query(
    `WITH repo_members AS (${REPO_MEMBER_RELATION_SQL}),
     -- H30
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
              -- The same "teams ahead" rank as ordering.ts.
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
            qe.assigned_room_id AS room_id, r.name AS room_name, r.name_i18n AS room_name_i18n,
            COALESCE(
              (SELECT jsonb_agg(jsonb_build_object('id', rm.id, 'name', rm.name, 'name_i18n', rm.name_i18n) ORDER BY rm.name ASC)
                 FROM queue_group_challenges self
                 JOIN room_queue_groups rqg ON rqg.queue_group_id = self.queue_group_id
                 JOIN rooms rm ON rm.id = rqg.room_id
                WHERE self.challenge_id = qe.challenge_id),
              '[]'::jsonb
            ) AS judging_rooms,
            busy.room_id AS busy_room_id, busy.room_name AS busy_room_name, busy.room_name_i18n AS busy_room_name_i18n,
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
         SELECT br.id AS room_id, br.name AS room_name, br.name_i18n AS room_name_i18n, bqe.status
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
  // An entry of another edition answers 404.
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
