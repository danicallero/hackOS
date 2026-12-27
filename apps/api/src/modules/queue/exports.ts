import { instantToWallClock } from "@hackos/shared/event-time";
import { isWeighted } from "@hackos/shared/judging-scores";
import type { I18nText } from "@hackos/shared/questions";
import { pool } from "../../db/pool.js";
import { toCsv } from "../../lib/csv.js";
import { resolveChallengePanel } from "./criteria-merge.js";
import { readQueueEstimates } from "./estimates.js";
import { assertQueueChallengeReadScope } from "./fixture-scope.js";
import { queuePositionsSql } from "./positions.js";
import { RESTING_TEAMS_SQL } from "./rest.js";
import { panelOf } from "./sheets.js";

/** H40 */

export async function exportQueueCsv(challengeId: number, fixtureMarker: boolean): Promise<string> {
  await assertQueueChallengeReadScope(pool, challengeId, fixtureMarker);
  const { rows } = await pool.query(
    `SELECT qe.id, r.name AS repo_name, qe.status,
            CASE WHEN qe.status IN ('waiting', 'called') THEN p.position END AS position, qe.call_count,
            qe.called_at, qe.completed_at
       FROM queue_entries qe
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
       LEFT JOIN (${queuePositionsSql(
         "SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1",
       )}) p ON p.repo_id = qe.repo_id
      WHERE qe.challenge_id = $1
      ORDER BY position ASC NULLS LAST, qe.id ASC`,
    [challengeId, fixtureMarker],
  );
  const header = [
    "id",
    "repo_name",
    "status",
    "position",
    "call_count",
    "called_at",
    "completed_at",
  ];
  return toCsv(
    header,
    rows.map((r: Record<string, unknown>) => header.map((h) => r[h])),
  );
}

/**
 * H40: every queue of the edition, to run judging on paper if the system goes down. One row per
 * team and queue (H46), on the entry that holds its turn. A team not yet called shows every room
 * that may call it.
 */
export async function exportAllQueuesCsv(fixtureMarker: boolean): Promise<string> {
  const { rows } = await pool.query<{
    queue_group_id: number;
    queue: string;
    rooms: string | null;
    position: number | null;
    call_rank: number | null;
    project_id: number;
    project: string;
    status: string;
    rest_ends_at: Date | null;
    timezone: string;
  }>(
    `WITH turns AS (
       SELECT DISTINCT ON (qgc.queue_group_id, qe.repo_id)
              qgc.queue_group_id, qe.*
         FROM queue_entries qe
         JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
         JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $1
         JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $1
        WHERE qe.event_key = current_edition()
        ORDER BY qgc.queue_group_id, qe.repo_id,
                 CASE qe.status
                   WHEN 'presenting' THEN 0 WHEN 'in_room' THEN 1 WHEN 'called' THEN 2
                   WHEN 'completed' THEN 3 WHEN 'waiting' THEN 4 ELSE 5 END,
                 qe.position ASC NULLS LAST, qe.id ASC
     )
     SELECT turn.queue_group_id, qg.display_name AS queue,
            COALESCE(assigned.name, CASE WHEN turn.status = 'waiting' THEN (
              SELECT string_agg(serving.name, ' / ' ORDER BY serving.name, serving.id)
                FROM rooms serving
               WHERE serving.queue_group_id = turn.queue_group_id) END) AS rooms,
            p.position, p.call_rank, r.id AS project_id, r.name AS project, turn.status,
            CASE WHEN turn.status = 'waiting' THEN rest.rest_ends_at END AS rest_ends_at,
            (SELECT timezone FROM editions WHERE event_key = current_edition()) AS timezone
       FROM turns turn
       JOIN queue_groups qg ON qg.id = turn.queue_group_id
       JOIN repos r ON r.id = turn.repo_id
       LEFT JOIN rooms assigned ON assigned.id = turn.assigned_room_id
       LEFT JOIN (${queuePositionsSql("SELECT queue_group_id FROM turns")}) p
         ON p.entry_id = turn.id AND p.queue_group_id = turn.queue_group_id
       LEFT JOIN (${RESTING_TEAMS_SQL}) rest ON rest.repo_id = turn.repo_id
      ORDER BY queue, turn.queue_group_id,
               CASE turn.status
                 WHEN 'presenting' THEN 0 WHEN 'in_room' THEN 1
                 WHEN 'called' THEN 2 WHEN 'waiting' THEN 2
                 WHEN 'completed' THEN 3 ELSE 4 END,
               p.position ASC NULLS LAST, turn.completed_at ASC NULLS LAST, turn.id`,
    [fixtureMarker],
  );
  const estimates = await readQueueEstimates(
    pool,
    rows.map((row) => row.queue_group_id),
  );
  const now = Date.now();
  const callTime = (row: (typeof rows)[number]) => {
    const minutes =
      estimates.get(row.queue_group_id)?.etaMinutes(row.call_rank, row.rest_ends_at) ?? null;
    if (minutes === null) return null;
    const at = new Date(now + minutes * 60_000).toISOString();
    return instantToWallClock(at, row.timezone).replace("T", " ");
  };
  return toCsv(
    ["queue", "room", "position", "project_id", "project", "status", "estimated_call"],
    rows.map((row) => [
      row.queue,
      row.rooms,
      row.position,
      row.project_id,
      row.project,
      row.status,
      callTime(row),
    ]),
  );
}

const csvAnswer = (value: unknown) => (Array.isArray(value) ? value.join("; ") : (value ?? ""));

/** H40: criteria may be strings or {key} objects. The key is internal, so the column has the name. */
function csvCriterion(raw: unknown): { key: string; name: string }[] {
  if (typeof raw === "string") return [{ key: raw, name: raw }];
  const { key, label } = (raw ?? {}) as { key?: unknown; label?: Partial<I18nText> };
  if (typeof key !== "string") return [];
  return [{ key, name: label?.en || label?.es || label?.gl || key }];
}

export async function exportEvaluationsCsv(
  challengeId: number,
  fixtureMarker: boolean,
): Promise<string> {
  await assertQueueChallengeReadScope(pool, challengeId, fixtureMarker);
  // H46: the export columns must match the form judges filled.
  const raw: unknown[] = await resolveChallengePanel(pool, challengeId);
  const criteria = raw.flatMap(csvCriterion);

  const { rows } = await pool.query(
    `SELECT r.name AS repo_name, ar.status, ar.notes, ar.scores, ar.total
       FROM queue_entries qe
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
      LEFT JOIN attempt_review ar ON ar.attempt_id = qe.id
      WHERE qe.challenge_id = $1
      ORDER BY qe.position ASC NULLS LAST, qe.id ASC`,
    [challengeId, fixtureMarker],
  );

  const weighted = panelOf(raw).questions.some((question) => isWeighted(question));
  const header = [
    "repo_name",
    "status",
    ...criteria.map((c) => c.name),
    ...(weighted ? ["total"] : []),
    "notes",
  ];
  return toCsv(
    header,
    rows.map(
      (r: {
        repo_name: string;
        status: string | null;
        notes: string | null;
        scores: Record<string, unknown> | null;
        total: string | null;
      }) => [
        r.repo_name,
        r.status ?? "not_evaluated",
        ...criteria.map((c) => csvAnswer(r.scores?.[c.key])),
        ...(weighted ? [r.total ?? ""] : []),
        r.notes ?? "",
      ],
    ),
  );
}
