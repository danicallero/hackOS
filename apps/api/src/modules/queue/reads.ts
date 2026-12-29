import type { ScoringMode } from "@hackos/shared/judging-scores";
import type { LocalizedRoom } from "@hackos/shared/localized-text";
import type { I18nText } from "@hackos/shared/questions";
import { paceFigures, roomsInUseCount } from "@hackos/shared/queue-estimate";
import { pool, type Queryable } from "../../db/pool.js";
import { NotFoundError } from "../../runtime/errors.js";
import { queueRoomFixtureMarkers } from "./broadcast.js";
import { finishTime, type QueueEstimate, readQueueEstimates } from "./estimates.js";
import { assertQueueChallengeReadScope, assertQueueEntryScope } from "./fixture-scope.js";
import { QUEUE_GROUP_LABEL_JOIN, QUEUE_GROUP_LABEL_SQL } from "./groups.js";
import { REPO_MEMBER_RELATION_SQL } from "./membership.js";
import { hidesPlace, type Places, readPlaces } from "./places.js";
import { queuePositionsSql } from "./positions.js";
import { FURTHEST_ENTRY_SQL, queueTeamStatusesSql } from "./progress.js";
import { RESTING_TEAMS_SQL } from "./rest.js";
import { revealedToTeamSql } from "./revealed.js";
import { ROOM_COLUMNS_SQL } from "./room-columns.js";
import { roomTextsOf } from "./room-texts.js";
import type { QueueEntryRow } from "./types.js";
import { ROOM_WAITING_CAPACITY_SQL } from "./waiting-capacity.js";

const QUEUE_ENTRY_SELECT = `qe.*, r.name AS repo_name, r.description AS repo_description,
 r.github_url AS repo_github_url,r.demo_url AS repo_demo_url,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('userId',u.id,'email',u.email,'name',u.name,'surname',u.surname,'image',CASE WHEN u.photo_key IS NOT NULL THEN '/api/users/'||u.id||'/photo?v='||left(regexp_replace(u.photo_key,'^.*/',''),12) END,'source','native','matchType','manual') ORDER BY u.name,u.id)
 FROM submissions s JOIN users u ON u.id=s.user_id
 WHERE s.repo_id=qe.repo_id AND s.status='active' AND u.account_state='active' AND u.is_test_account=r.is_test_account),'[]'::jsonb) AS repo_members`;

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
      scoring: ScoringMode;
    }
  >();
  if (roomIds.length === 0) return labels;
  const { rows } = await pool.query(
    `SELECT rm.id AS room_id, c.id, c.title, qg.id AS queue_group_id, qg.display_name,
            e.name AS enterprise_name,
            COALESCE(qg.judging_panel_criteria, c.judging_panel_criteria) AS judging_panel_criteria,
            COALESCE(qg.scoring, c.scoring, 'each_judge') AS scoring,
            (SELECT COUNT(*)::int FROM queue_group_challenges q
              WHERE q.queue_group_id = qg.id) AS challenge_count
       FROM rooms rm
       JOIN queue_groups qg ON qg.id = rm.queue_group_id
       JOIN enterprises e ON e.id = qg.enterprise_id
       LEFT JOIN LATERAL (
         SELECT ch.id, ch.title, ch.judging_panel_criteria, ch.scoring
           FROM queue_group_challenges qgc
           JOIN challenges ch ON ch.id = qgc.challenge_id AND ch.is_test_account = false
          WHERE qgc.queue_group_id = qg.id
          ORDER BY ch.id ASC
          LIMIT 1
       ) c ON true
      WHERE rm.id = ANY($1::int[])
        AND NOT EXISTS (
          SELECT 1
            FROM queue_group_challenges hidden_qgc
            JOIN challenges hidden_c ON hidden_c.id = hidden_qgc.challenge_id
           WHERE hidden_qgc.queue_group_id = qg.id
             AND hidden_c.is_test_account = true
        )
      ORDER BY rm.id`,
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
      scoring: row.scoring,
    });
  }
  return labels;
}

type RankedQueueEntry = Omit<QueueEntryRow, "position"> & {
  position: number;
  call_rank: number | null;
  rest_ends_at: Date | null;
  queued_challenge_ids: number[];
} & Record<string, unknown>;

/**
 * H41, H46: the called teams and the queue behind them, one line per team, numbered once for every
 * room that serves the group.
 */
async function queueViewsByGroup(queueGroupIds: number[]) {
  const { rows } = await pool.query<RankedQueueEntry & { set_key: number }>(
    `SELECT p.queue_group_id AS set_key, ${QUEUE_ENTRY_SELECT},
            p.position AS position, p.call_rank,
            CASE WHEN p.status = 'waiting' THEN rest.rest_ends_at END AS rest_ends_at,
            (SELECT COALESCE(jsonb_agg(DISTINCT o.challenge_id), '[]'::jsonb)
               FROM queue_entries o
               JOIN queue_group_challenges og ON og.challenge_id = o.challenge_id
              WHERE og.queue_group_id = p.queue_group_id
                AND o.repo_id = qe.repo_id
                AND o.status = 'waiting') AS queued_challenge_ids
       FROM (${queuePositionsSql("$1::int[]")}) p
       JOIN queue_entries qe ON qe.id = p.entry_id
       JOIN repos r ON r.id = qe.repo_id
       LEFT JOIN (${RESTING_TEAMS_SQL}) rest ON rest.repo_id = qe.repo_id
      WHERE p.is_test_account = false
      ORDER BY p.queue_group_id, p.position`,
    [queueGroupIds],
  );
  return groupBy(
    rows,
    (row) => row.set_key,
    ({ set_key: _group, ...row }) => row,
  );
}

/** The first number after the called teams: where a queued team can be moved to at the earliest. */
const firstWaitingPosition = (entries: { status: string }[]) =>
  entries.filter((entry) => entry.status === "called").length + 1;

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
    return { group, challenges, firstWaitingPosition: 1, entries: [] };
  }

  const { rows: entries } = await pool.query(
    `WITH positions AS MATERIALIZED (${queuePositionsSql("ARRAY[$3::int]")})
     SELECT * FROM (
       SELECT DISTINCT ON (qe.repo_id)
              qe.id, qe.repo_id, qe.challenge_id, qe.status, p.position,
              qe.called_at, qe.assigned_room_id,
              CASE WHEN qe.status = 'waiting' THEN rest.rest_ends_at END AS rest_ends_at,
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
         LEFT JOIN positions p ON p.entry_id = qe.id
         LEFT JOIN (${RESTING_TEAMS_SQL}) rest ON rest.repo_id = qe.repo_id
        WHERE qe.challenge_id = ANY($1)
          AND qe.status NOT IN ('cancelled', 'disqualified')
        ORDER BY qe.repo_id, ${FURTHEST_ENTRY_SQL},
                 qe.position ASC NULLS LAST, qe.id ASC
     ) merged
      ORDER BY CASE merged.status
                 WHEN 'presenting' THEN 0 WHEN 'in_room' THEN 1 WHEN 'called' THEN 2
                 WHEN 'waiting' THEN 3 ELSE 4 END,
               merged.position ASC NULLS LAST, merged.id ASC`,
    [challengeIds, fixtureMarker, queueGroupId],
  );

  return { group, challenges, firstWaitingPosition: firstWaitingPosition(entries), entries };
}

/** H40, H46: of the whole queue the challenge is judged in, each team once. */
export async function challengeProgress(challengeId: number, fixtureMarker: boolean) {
  await assertQueueChallengeReadScope(pool, challengeId, fixtureMarker);
  const { rows } = await pool.query(
    `SELECT team.status, COUNT(*)::int AS count
       FROM (${queueTeamStatusesSql(
         "(SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1)",
         "$2",
       )}) team
      GROUP BY team.status`,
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

/** H36, H37: the judging desk's view. Evaluations are staff data, so never on the TV feed. */
export async function judgingRoomView(roomId: number, judgeId: number) {
  const view = await roomView(roomId, { includeCrossRoomSkips: true });
  // Read second: a team that finishes between both reads must not be missing from both.
  const [evaluated, scorer] = await Promise.all([
    evaluatedInRoom(roomId, judgeId),
    roomScorer(roomId),
  ]);
  return { ...view, evaluated, scorer };
}

/**
 * Of the sheet the judge ($2) fills in for the entry `qe`: the shared one if there is one, else
 * their own. An evaluation without sheets is from the previous release and was everybody's.
 */
const JUDGE_SHEET_STATUS_SQL = `
  SELECT CASE WHEN count(*) = 0 THEN ar.status
              WHEN bool_or(s.shared) THEN
                CASE WHEN bool_or(s.shared AND s.completed_at IS NOT NULL) THEN 'submitted' ELSE 'draft' END
              WHEN bool_or(s.judge_id = $2 AND s.completed_at IS NOT NULL) THEN 'submitted'
              WHEN bool_or(s.judge_id = $2) THEN 'draft'
         END AS status,
         COALESCE(max(s.scores::text) FILTER (WHERE s.shared),
                  max(s.scores::text) FILTER (WHERE s.judge_id = $2))::jsonb AS scores
    FROM judging_sheets s
   WHERE s.attempt_id = qe.id
     AND (s.shared OR s.scores <> '{}'::jsonb OR s.notes <> '')`;

/** H36 */
async function roomScorer(roomId: number) {
  const { rows } = await pool.query<{ id: number; name: string; surname: string }>(
    `SELECT u.id, u.name, u.surname FROM rooms rm JOIN users u ON u.id = rm.scorer_id
      WHERE rm.id = $1`,
    [roomId],
  );
  return rows[0] ?? null;
}

/** The judge's sheets still to finish first, then the latest team out of the room. */
async function evaluatedInRoom(roomId: number, judgeId: number) {
  const { rows } = await pool.query(
    `SELECT ${QUEUE_ENTRY_SELECT}, sheet.status AS review_status, sheet.scores
       FROM queue_entries qe
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = false
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = false
       JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
       JOIN rooms rm ON rm.id = qe.assigned_room_id AND rm.queue_group_id = qgc.queue_group_id
       LEFT JOIN attempt_review ar ON ar.attempt_id = qe.id
       LEFT JOIN LATERAL (${JUDGE_SHEET_STATUS_SQL}) sheet ON true
      WHERE qe.assigned_room_id = $1 AND qe.status = 'completed'
        AND qe.event_key = current_edition()
      ORDER BY sheet.status IS NOT DISTINCT FROM 'submitted', qe.completed_at DESC NULLS LAST, qe.id`,
    [roomId, judgeId],
  );
  return rows;
}

function groupBy<Row, Value>(rows: Row[], key: (row: Row) => unknown, value: (row: Row) => Value) {
  const byKey = new Map<number, Value[]>();
  for (const row of rows) {
    const id = Number(key(row));
    const list = byKey.get(id) ?? [];
    list.push(value(row));
    byKey.set(id, list);
  }
  return byKey;
}

export async function roomStates(roomIds: number[]) {
  const { rows } = await pool.query(
    `SELECT rm.id AS room_id, rm.is_paused, rm.updated_at,
            ${ROOM_WAITING_CAPACITY_SQL} AS max_in_waiting_area
       FROM rooms rm
       LEFT JOIN queue_groups qg ON qg.id = rm.queue_group_id
      WHERE rm.id = ANY($1::int[])`,
    [roomIds],
  );
  return new Map<number, Record<string, unknown>>(rows.map((row) => [Number(row.room_id), row]));
}

/** H29. A call from before the queue was cleared was a rehearsal. */
async function roomsThatCalled(roomIds: number[]) {
  const { rows } = await pool.query<{ room_id: number }>(
    `SELECT DISTINCT (h.metadata->>'roomId')::int AS room_id
       FROM queue_entries qe
       JOIN queue_history h ON h.queue_entry_id = qe.id
                           AND h.action IN ('call_next', 'manual_call')
      WHERE qe.event_key = current_edition()
        AND h.metadata->>'roomId' = ANY($1::text[])
        AND NOT EXISTS (SELECT 1 FROM queue_history cleared
                         WHERE cleared.queue_entry_id = qe.id AND cleared.id > h.id
                           AND cleared.action = 'queue_clear')`,
    [roomIds.map(String)],
  );
  return new Set(rows.map((row) => row.room_id));
}

async function activeEntryByRoom(roomIds: number[]) {
  const { rows } = await pool.query(
    `SELECT DISTINCT ON (qe.assigned_room_id) ${QUEUE_ENTRY_SELECT}
       FROM queue_entries qe
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = false
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = false
       JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
       JOIN rooms rm
         ON rm.id = qe.assigned_room_id
        AND rm.queue_group_id = qgc.queue_group_id
      WHERE qe.assigned_room_id = ANY($1::int[]) AND qe.status IN ('in_room', 'presenting')
      ORDER BY qe.assigned_room_id, qe.id`,
    [roomIds],
  );
  return new Map<number, Record<string, unknown>>(
    rows.map((row) => [Number(row.assigned_room_id), row]),
  );
}

async function queueByRoom(roomIds: number[]) {
  const { rows } = await pool.query<{ room_id: number; queue_group_id: number }>(
    `SELECT id AS room_id, queue_group_id FROM rooms
      WHERE id = ANY($1::int[]) AND queue_group_id IS NOT NULL`,
    [roomIds],
  );
  const entriesByGroup =
    rows.length > 0
      ? await queueViewsByGroup([...new Set(rows.map((row) => Number(row.queue_group_id)))])
      : new Map<number, RankedQueueEntry[]>();
  const estimates = await readQueueEstimates(pool, [...entriesByGroup.keys()]);
  return new Map(
    rows.map((row) => {
      const roomId = Number(row.room_id);
      const groupId = Number(row.queue_group_id);
      const entries = entriesByGroup.get(groupId) ?? [];
      const estimate = estimates.get(groupId);
      return [
        roomId,
        {
          called: entries.filter(
            (entry) => entry.status === "called" && Number(entry.assigned_room_id) === roomId,
          ),
          next: entries
            .filter((entry) => entry.status === "waiting")
            .map((entry) => ({
              ...entry,
              eta_minutes: estimate?.etaMinutes(entry.call_rank, entry.rest_ends_at) ?? null,
            })),
          firstWaitingPosition: firstWaitingPosition(entries),
        },
      ] as const;
    }),
  );
}

/** Rooms that do not exist are omitted; results follow the order of `roomIds`. */
export async function roomViews(roomIds: number[], opts: { includeCrossRoomSkips?: boolean } = {}) {
  const ids = [...new Set(roomIds)];
  if (ids.length === 0) return [];
  const { rows: roomRows } = await pool.query(
    `SELECT ${ROOM_COLUMNS_SQL} FROM rooms WHERE id = ANY($1::int[]) AND event_key = current_edition()`,
    [ids],
  );
  const roomById = new Map<number, Record<string, unknown>>(
    roomRows.map((row) => [Number(row.id), row]),
  );
  const present = ids.filter((id) => roomById.has(id));
  if (present.length === 0) return [];

  const stateByRoom = await roomStates(present);
  const activeByRoom = await activeEntryByRoom(present);

  // H29, H41, H46
  const labelByRoom = await roomQueueLabels(present);
  const queues = await queueByRoom(present);
  const calledBefore = await roomsThatCalled(present);

  // H30, #203: explains why a waiting team was not called into this room, without mutating.
  const skipsByRoom = opts.includeCrossRoomSkips
    ? await crossRoomSkipReasons(
        present.map((roomId) => ({
          roomId,
          entries: queues.get(roomId)?.next ?? [],
        })),
      )
    : new Map<number, CrossRoomSkip[]>();

  return present.map((roomId) => ({
    room: roomById.get(roomId) as Record<string, unknown> & LocalizedRoom & { id: number },
    state: (stateByRoom.get(roomId) ?? undefined) as { is_paused?: boolean } | undefined,
    challenge: labelByRoom.get(roomId) ?? null,
    active: activeByRoom.get(roomId) ?? null,
    called: queues.get(roomId)?.called ?? [],
    next: queues.get(roomId)?.next ?? [],
    firstWaitingPosition: queues.get(roomId)?.firstWaitingPosition ?? 1,
    has_called:
      calledBefore.has(roomId) ||
      activeByRoom.has(roomId) ||
      Boolean(queues.get(roomId)?.called.length),
    crossRoomSkips: skipsByRoom.get(roomId) ?? [],
  }));
}

type WaitingRow = { id: number; repo_id: number; challenge_id: number; position: number };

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
    await pool.query(
      `SELECT ${ROOM_COLUMNS_SQL} FROM rooms WHERE id = $1 AND event_key = current_edition()`,
      [roomId],
    )
  ).rows[0];
  if (!room) throw new NotFoundError("Room not found", { roomId });

  const enterprise =
    (
      await pool.query(
        `SELECT rm.enterprise_id, e.name AS enterprise_name,
                rm.enterprise_assigned_at AS assigned_at, rm.enterprise_assigned_by AS assigned_by,
                u.name AS assigned_by_name, u.surname AS assigned_by_surname,
                u.email AS assigned_by_email
           FROM rooms rm
           JOIN enterprises e ON e.id = rm.enterprise_id
           LEFT JOIN users u ON u.id = rm.enterprise_assigned_by
          WHERE rm.id = $1`,
        [roomId],
      )
    ).rows[0] ?? null;

  const queueGroup =
    (
      await pool.query(
        `SELECT qg.id, qg.display_name, qg.enterprise_id, e.name AS enterprise_name,
                rm.queue_assigned_at AS assigned_at, rm.queue_assigned_by AS assigned_by,
                u.name AS assigned_by_name, u.surname AS assigned_by_surname,
                u.email AS assigned_by_email
           FROM rooms rm
           JOIN queue_groups qg ON qg.id = rm.queue_group_id
           JOIN enterprises e ON e.id = qg.enterprise_id
           LEFT JOIN users u ON u.id = rm.queue_assigned_by
          WHERE rm.id = $1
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
    `SELECT qgc.challenge_id, c.title, c.visibility, rm.queue_assigned_at AS assigned_at,
            rm.queue_assigned_by AS assigned_by, rm.queue_group_id, qg.display_name AS queue_group_name,
            u.name AS assigned_by_name, u.surname AS assigned_by_surname, u.email AS assigned_by_email
       FROM rooms rm
       JOIN queue_groups qg ON qg.id = rm.queue_group_id
       JOIN queue_group_challenges qgc ON qgc.queue_group_id = rm.queue_group_id
       JOIN challenges c ON c.id = qgc.challenge_id AND c.is_test_account = false
       LEFT JOIN users u ON u.id = rm.queue_assigned_by
      WHERE rm.id = $1
      ORDER BY c.title ASC, qgc.challenge_id ASC`,
    [roomId],
  );

  // H46: every member of the owning company judges.
  const judgeAssignments = await pool.query(
    `SELECT s.user_id, u.name, u.surname, u.email,
            s.joined_at AS assigned_at, rm.enterprise_id, rm.queue_group_id
       FROM rooms rm
       JOIN sponsors s ON s.enterprise_id = rm.enterprise_id
       JOIN users u ON u.id = s.user_id
          AND u.account_state = 'active'
          AND u.is_test_account = false
      WHERE rm.id = $1 AND rm.queue_group_id IS NOT NULL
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

/** H41, H45: who sits where, naming only companies and challenges that are public. */
async function publicRoomHosts(roomIds: number[]) {
  const { rows } = await pool.query<{
    room_id: number;
    enterprise_name: string | null;
    challenges: string[];
    has_hidden: boolean;
  }>(
    `SELECT rm.id AS room_id, e.name AS enterprise_name,
            ARRAY(SELECT c.title
                    FROM queue_group_challenges qgc
                    JOIN challenges c ON c.id = qgc.challenge_id
                   WHERE qgc.queue_group_id = rm.queue_group_id
                     AND c.visibility = 'visible' AND c.is_test_account = false
                   ORDER BY c.id) AS challenges,
            EXISTS (SELECT 1
                      FROM queue_group_challenges qgc
                      JOIN challenges c ON c.id = qgc.challenge_id
                     WHERE qgc.queue_group_id = rm.queue_group_id
                       AND c.visibility <> 'visible') AS has_hidden
       FROM rooms rm
       LEFT JOIN enterprises e ON e.id = rm.enterprise_id AND e.visibility = 'visible'
      WHERE rm.id = ANY($1::int[])`,
    [roomIds],
  );
  return new Map(
    rows.map((row) => [
      Number(row.room_id),
      {
        host: { enterprise_name: row.enterprise_name, challenges: row.challenges },
        hasHidden: row.has_hidden,
      },
    ]),
  );
}

/**
 * H41: mapped field by field so a new operational field cannot leak to the public screens. H38:
 * before the judging starts, a room with nobody called or inside says nothing about its queue.
 */
export async function publicRoomViews() {
  const places = await readPlaces(pool);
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
          rest_ends_at: value.rest_ends_at,
        }
      : null;
  const hides = (view: (typeof views)[number]) =>
    hidesPlace(places, {
      status: "waiting",
      eventKey: view.room.event_key as string,
      synthetic: false,
    }) !== null;
  const idle = (view: (typeof views)[number]) =>
    hides(view) && !view.active && view.called.length === 0;
  const hosts = await publicRoomHosts(realRoomIds);
  /** H45: the queue takes its name from its challenges, so it is only told once all are public. */
  const queueTitle = (view: (typeof views)[number]) => {
    const known = hosts.get(Number(view.room.id));
    return known?.hasHidden ? known.host.challenges.join(", ") : view.challenge?.title;
  };
  return views.map((view) => ({
    room: {
      id: view.room.id,
      ...roomTextsOf(view.room),
    },
    state: { is_paused: view.state?.is_paused ?? true },
    /** Judging has not reached this room: the wall shows where it is and who sits there. */
    idle: idle(view),
    host: hosts.get(Number(view.room.id))?.host ?? null,
    challenge:
      view.challenge && queueTitle(view) && !idle(view)
        ? {
            id: view.challenge.id,
            title: queueTitle(view),
            enterprise_name: hosts.get(Number(view.room.id))?.host.enterprise_name ?? null,
            // H46: the TV clusters rooms by queue group.
            queue_group_id: view.challenge.queue_group_id,
          }
        : null,
    active: entry(view.active),
    called: view.called.map((value: Record<string, unknown>) => entry(value)),
    next: hides(view) ? [] : view.next.map((value: Record<string, unknown>) => entry(value)),
    has_called: view.has_called,
    crossRoomSkips: [],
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
    WHERE id = ${userRef} AND account_state = 'active'
 ), my_repos AS (
   SELECT s.repo_id
     FROM submissions s
     JOIN users su ON su.id = s.user_id
     JOIN repos sr ON sr.id = s.repo_id
     CROSS JOIN viewer v
    WHERE s.user_id = ${userRef} AND s.status = 'active'
      AND sr.event_key = current_edition()
      AND su.account_state = 'active'
      AND su.is_test_account = v.is_test_account
      AND sr.is_test_account = v.is_test_account
 ), enterprise_markers AS (
   SELECT s.enterprise_id, u.is_test_account AS marker
     FROM sponsors s
     JOIN users u ON u.id = s.user_id
   UNION ALL
   SELECT enterprise_id, is_test_account AS marker
     FROM challenges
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
   SELECT rm.id AS room_id, u.is_test_account AS marker
     FROM rooms rm
     JOIN sponsors s ON s.enterprise_id = rm.enterprise_id
     JOIN users u ON u.id = s.user_id
   UNION ALL
   SELECT rm.id AS room_id, c.is_test_account AS marker
     FROM rooms rm
     JOIN challenges c ON c.enterprise_id = rm.enterprise_id
   UNION ALL
   SELECT rm.id AS room_id, u.is_test_account AS marker
     FROM rooms rm
     JOIN queue_groups qg ON qg.id = rm.queue_group_id
     JOIN sponsors s ON s.enterprise_id = qg.enterprise_id
     JOIN users u ON u.id = s.user_id
   UNION ALL
   SELECT rm.id AS room_id, c.is_test_account AS marker
     FROM rooms rm
     JOIN queue_groups qg ON qg.id = rm.queue_group_id
     JOIN challenges c ON c.enterprise_id = qg.enterprise_id
   UNION ALL
   SELECT rm.id AS room_id, c.is_test_account AS marker
     FROM rooms rm
     JOIN queue_group_challenges qgc ON qgc.queue_group_id = rm.queue_group_id
     JOIN challenges c ON c.id = qgc.challenge_id
 UNION ALL
   -- A malformed cross-marker entry is excluded from the room marker; the
   -- entry itself is filtered below, while transition paths reject the graph.
   SELECT rm.id AS room_id, r.is_test_account AS marker
     FROM rooms rm
     JOIN queue_group_challenges qgc ON qgc.queue_group_id = rm.queue_group_id
     JOIN challenges c ON c.id = qgc.challenge_id
     JOIN queue_entries qe ON qe.challenge_id = qgc.challenge_id
     JOIN repos r ON r.id = qe.repo_id
    WHERE r.is_test_account = c.is_test_account
 ), room_graphs AS (
   SELECT id AS room_id FROM rooms WHERE enterprise_id IS NOT NULL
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
          AND ${revealedToTeamSql("c", "qe")}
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
          AND ${revealedToTeamSql("challenge", "qe")}
        ORDER BY qe.repo_id, qgc.queue_group_id,
                 CASE qe.status
                   WHEN 'presenting' THEN 0 WHEN 'in_room' THEN 1 WHEN 'called' THEN 2
                   WHEN 'completed' THEN 3 WHEN 'waiting' THEN 4 ELSE 5 END,
                 qe.position ASC NULLS LAST, qe.id ASC
     ), positions AS (
       ${queuePositionsSql("SELECT queue_key FROM my_entries")}
     ), resting AS (
       ${RESTING_TEAMS_SQL}
     )
     SELECT qe.*, r.name AS repo_name,
            -- H45: a shared queue is named after its challenges, so a hidden one keeps its name back.
            CASE WHEN EXISTS (
              SELECT 1 FROM queue_group_challenges sibling
                JOIN challenges secret ON secret.id = sibling.challenge_id
               WHERE sibling.queue_group_id = mine.queue_key
                 AND secret.visibility <> 'visible' AND NOT secret.is_test_account
            ) THEN c.title ELSE ${QUEUE_GROUP_LABEL_SQL} END AS challenge_title,
            ar.id AS called_room_id, ar.name AS called_room_name, ar.location AS called_room_location,
            ar.name_i18n AS called_room_name_i18n, ar.location_i18n AS called_room_location_i18n,
            p.position AS queue_position, p.call_rank, rest.rest_ends_at,
            r.is_test_account AS synthetic,
            -- #966 Live Activity progress: every team in this queue (group),
            -- judged or still to go, counted like queue_position (one per repo).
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
            -- H31: letting a team in changes no status. A reminder or a move to another
            -- room after it sends the team to a door again.
            COALESCE(qe.status = 'called' AND (
              SELECT h.action FROM queue_history h
               WHERE h.queue_entry_id = qe.id AND h.new_status = 'called'
               ORDER BY h.id DESC LIMIT 1
            ) = 'notify_enter', false) AS let_in,
            mine.queue_key AS queue_group_id,
            COALESCE(
              (SELECT jsonb_agg(
                        jsonb_build_object('id', rm.id, 'name', rm.name, 'name_i18n', rm.name_i18n,
                                           'location', rm.location, 'location_i18n', rm.location_i18n)
                        ORDER BY rm.name ASC
                      )
                 FROM queue_group_challenges self
                 JOIN visible_queue_groups vq ON vq.queue_group_id = self.queue_group_id
                 JOIN rooms rm ON rm.queue_group_id = self.queue_group_id
                 JOIN visible_rooms vr ON vr.room_id = rm.id
                WHERE self.challenge_id = qe.challenge_id),
              '[]'::jsonb
            ) AS possible_rooms
       FROM queue_entries qe
      JOIN challenges c ON c.id = qe.challenge_id
      ${QUEUE_GROUP_LABEL_JOIN}
      JOIN repos r ON r.id = qe.repo_id
      JOIN my_entries mine ON mine.id = qe.id
      JOIN viewer v ON v.is_test_account = r.is_test_account
      LEFT JOIN rooms called_rm
        ON called_rm.id = qe.assigned_room_id
       AND called_rm.queue_group_id = qgc_label.queue_group_id
      LEFT JOIN visible_rooms called_vr ON called_vr.room_id = called_rm.id
      LEFT JOIN rooms ar ON ar.id = called_vr.room_id
      LEFT JOIN positions p ON p.entry_id = qe.id
      LEFT JOIN resting rest ON rest.repo_id = qe.repo_id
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
  event_key: string;
  synthetic: boolean;
  queue_position: number | null;
  call_rank: number | null;
  rest_ends_at: Date | null;
  called_at: string | null;
  precalled_at: string | null;
  let_in: boolean;
  called_room_id: number | null;
  called_room_name: string | null;
  called_room_name_i18n: I18nText | null;
  called_room_location: string | null;
  called_room_location_i18n: I18nText | null;
  possible_rooms: QueueRoom[];
  queue_total: number | null;
  called_ahead: number | null;
  queue_group_id: number;
};

/** Before the start even a called team only knows the room it is called to. */
const showsRooms = (places: Places, e: QueueStatusSqlRow) =>
  !hidesPlace(places, { status: "waiting", eventKey: e.event_key, synthetic: e.synthetic });

/** `queueStep` is for the Live Activity worker only; participants get `etaMinutes`. */
function queueStatusRow(e: QueueStatusSqlRow, estimate: QueueEstimate | undefined, places: Places) {
  const hidden = hidesPlace(places, { ...e, eventKey: e.event_key });
  return {
    entryId: e.id,
    challengeId: e.challenge_id,
    challengeTitle: e.challenge_title,
    repoId: e.repo_id,
    repoName: e.repo_name,
    status: e.status,
    hidden,
    position: hidden ? null : e.queue_position,
    etaMinutes: hidden ? null : (estimate?.etaMinutes(e.call_rank, e.rest_ends_at) ?? null),
    queueStep: hidden ? null : (estimate?.step(e.call_rank) ?? null),
    // #966
    queueTotal: e.status === "waiting" && !hidden ? e.queue_total : null,
    // #966
    calledAhead: e.status === "called" ? e.called_ahead : null,
    calledAt: e.called_at,
    precalled: e.precalled_at !== null,
    letIn: e.let_in,
    room: e.called_room_id
      ? {
          id: e.called_room_id,
          name: e.called_room_name ?? "",
          name_i18n: e.called_room_name_i18n,
          location: e.called_room_location,
          location_i18n: e.called_room_location_i18n,
        }
      : null,
    rooms: showsRooms(places, e) ? e.possible_rooms : [],
  };
}

export type ParticipantQueueStatus = ReturnType<typeof queueStatusRow>;

/** H38 */
export async function myQueueStatus(userId: number) {
  const rows = (await myQueueStatusMany([userId])).get(userId) ?? [];
  return rows.map(({ queueStep: _internal, ...row }) => row);
}

/** LATERAL over `userIds` so each user keeps their own marker, scope and order. */
export async function myQueueStatusMany(userIds: number[]) {
  const byUser = new Map<number, ParticipantQueueStatus[]>(userIds.map((id) => [id, []]));
  if (byUser.size > 0) {
    const places = await readPlaces(pool);
    const { rows } = await pool.query<QueueStatusSqlRow & { batch_user_id: number }>(
      `SELECT u.user_id AS batch_user_id, q.*
         FROM unnest($1::int[]) AS u(user_id)
        CROSS JOIN LATERAL (${queueStatusSql("u.user_id")}) q`,
      [[...byUser.keys()]],
    );
    const estimates = await readQueueEstimates(
      pool,
      rows.map((row) => row.queue_group_id),
    );
    for (const row of rows) {
      byUser
        .get(row.batch_user_id)
        ?.push(queueStatusRow(row, estimates.get(row.queue_group_id), places));
    }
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

/** H39: a room's pace is its queue's, because every room that serves it takes teams from it. */
export async function roomPace(
  roomId: number,
  requestedChallengeId?: number,
  fixtureMarker = false,
  startingEntryId?: number,
) {
  const { settings, queueGroupId, challengeIds } = await loadRoomTrack(
    roomId,
    requestedChallengeId,
    fixtureMarker,
  );
  const [pendingCount, estimates] = await Promise.all([
    countPendingTeams(pool, challengeIds, fixtureMarker),
    readQueueEstimates(pool, [queueGroupId], startingEntryId),
  ]);
  const { queue, timing } = estimates.get(queueGroupId) as QueueEstimate;
  const now = Date.now();
  const remainingMinutes = settings.schedule_end_at
    ? Math.max(0, (new Date(settings.schedule_end_at).getTime() - now) / 60_000)
    : null;
  const pace = paceFigures(queue, {
    pendingTeams: pendingCount,
    remainingMinutes,
    targetMinutes: timing.targetMinutes,
  });

  return {
    roomId,
    desiredMinutesPerTeam: timing.targetMinutes,
    judgingClosesAt: settings.schedule_end_at,
    estimatedFinishAt:
      pendingCount > 0 || queue.rooms.some((room) => room.team)
        ? finishTime(now, pace.requiredMinutes)
        : null,
    exceedsJudgingClose: pace.insufficientTime,
    estimatedCycleMinutes: timing.estimatedCycleMinutes,
    preparationMinutes: queue.preparationMinutes,
    configuredPreparationSeconds: Math.round(timing.configuredPreparationMinutes * 60),
    configuredPresentationSeconds: Math.round(timing.targetMinutes * 60),
    timingSampleCount: timing.sampleCount,
    observedPresentationMinutes: timing.observedPresentationMinutes,
    observedPreparationMinutes: timing.observedPreparationMinutes,
    roomCount: roomsInUseCount(queue),
    pendingCount,
    remainingMinutes,
    ...pace,
    // H34, #203
    calledTooLongThresholdMinutes: settings.called_too_long_threshold_minutes,
  };
}

async function loadRoomTrack(
  roomId: number,
  requestedChallengeId: number | undefined,
  fixtureMarker: boolean,
) {
  const [roomState, settingsRes, primaryRes] = await Promise.all([
    pool.query(`SELECT 1 FROM rooms WHERE id = $1`, [roomId]),
    pool.query(`SELECT * FROM queue_settings WHERE event_key = current_edition()`),
    // H29, H46
    pool.query<{ queue_group_id: number }>(
      `SELECT rm.queue_group_id
         FROM rooms rm
         JOIN queue_group_challenges qgc ON qgc.queue_group_id = rm.queue_group_id
         JOIN challenges c ON c.id = qgc.challenge_id AND c.is_test_account = $3
        WHERE rm.id = $1 AND ($2::int IS NULL OR qgc.challenge_id = $2)
        LIMIT 1`,
      [roomId, requestedChallengeId ?? null, fixtureMarker],
    ),
  ]);
  if (!roomState.rowCount) throw new NotFoundError("Room not found", { roomId });
  const queueGroupId = primaryRes.rows[0]?.queue_group_id ?? null;
  if (requestedChallengeId && queueGroupId === null)
    throw new NotFoundError("This room does not judge the requested track");
  const { rows } = await pool.query<{ challenge_id: number }>(
    `SELECT challenge_id FROM queue_group_challenges WHERE queue_group_id = $1`,
    [queueGroupId],
  );
  return {
    settings: settingsRes.rows[0],
    queueGroupId,
    challengeIds: rows.map((row) => row.challenge_id),
  };
}

/** Distinct teams, not rows. */
export async function countPendingTeams(
  db: Queryable,
  challengeIds: number[],
  fixtureMarker: boolean,
) {
  const { rows } = await db.query<{ n: number }>(
    `SELECT COUNT(DISTINCT repo_id)::int AS n FROM queue_entries
      WHERE challenge_id = ANY($1) AND status IN ('waiting', 'called')
        AND repo_id IN (SELECT pe.repo_id FROM project_eligibility pe JOIN repos project ON project.id=pe.repo_id WHERE project.is_test_account = $2 AND pe.eligible)`,
    [challengeIds, fixtureMarker],
  );
  return rows[0]?.n ?? 0;
}

/** Canceled entries are excluded because they were never queued. */
export async function repoChallenges(repoId: number) {
  const { rows } = await pool.query(
    `WITH repo_members AS (${REPO_MEMBER_RELATION_SQL}),
     positions AS (
       SELECT ranked.*
         FROM (${queuePositionsSql(`SELECT own.queue_group_id FROM queue_entries mine
                 JOIN queue_group_challenges own ON own.challenge_id = mine.challenge_id
                WHERE mine.repo_id = $1`)}) ranked
        WHERE ranked.repo_id = $1
     ),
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
            CASE WHEN qe.status IN ('waiting', 'called') THEN p.position END AS position,
            CASE WHEN qe.status = 'waiting' THEN p.call_rank END AS call_rank,
            CASE WHEN qe.status = 'waiting' THEN rest.rest_ends_at END AS rest_ends_at,
            qe.called_at, qe.call_count,
            qgc.queue_group_id, qg.display_name AS queue_name,
            qe.assigned_room_id AS room_id, r.name AS room_name, r.name_i18n AS room_name_i18n,
            COALESCE(
              (SELECT jsonb_agg(jsonb_build_object('id', rm.id, 'name', rm.name, 'name_i18n', rm.name_i18n) ORDER BY rm.name ASC)
                 FROM queue_group_challenges self
                 JOIN rooms rm ON rm.queue_group_id = self.queue_group_id
                WHERE self.challenge_id = qe.challenge_id),
              '[]'::jsonb
            ) AS judging_rooms,
            busy.room_id AS busy_room_id, busy.room_name AS busy_room_name, busy.room_name_i18n AS busy_room_name_i18n,
            busy.status AS busy_status,
            -- H30/H38: an ineligible project is never called (#931).
            COALESCE(prs.eligible, true) AS eligible
       FROM queue_entries qe
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = false
       JOIN repos repo ON repo.id = qe.repo_id AND repo.is_test_account = false
       LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
       LEFT JOIN queue_groups qg ON qg.id = qgc.queue_group_id
       LEFT JOIN positions p ON p.queue_group_id = qgc.queue_group_id
       LEFT JOIN rooms r ON r.id = qe.assigned_room_id
       LEFT JOIN project_eligibility prs ON prs.repo_id = qe.repo_id
       LEFT JOIN (${RESTING_TEAMS_SQL}) rest ON rest.repo_id = qe.repo_id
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
  const estimates = await readQueueEstimates(
    pool,
    rows.map((row) => row.queue_group_id),
  );
  return rows.map(
    ({
      call_rank,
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
      call_rank: number | null;
      rest_ends_at: Date | null;
      queue_group_id: number | null;
    }) => ({
      ...row,
      eta_minutes:
        estimates.get(row.queue_group_id)?.etaMinutes(call_rank, row.rest_ends_at) ?? null,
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
