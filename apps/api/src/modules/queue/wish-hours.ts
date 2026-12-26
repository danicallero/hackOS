import { type EstimateQueue, paceFigures } from "@hackos/shared/queue-estimate";
import type { Queryable } from "../../db/pool.js";
import { readQueueEstimates } from "./estimates.js";

/**
 * H20, H29: the hours behind "at the start", "around the middle" and "at the end". The project page
 * shows them and the draw aims at them, so both read them from here.
 */

/** Under an hour a third holds one or two teams, so the hours would say nothing. */
export const SHORT_QUEUE_MINUTES = 60;

/** From the first call to the end of the last team. */
export const queueMinutes = (queue: Omit<EstimateQueue, "startsInMinutes">, teams: number) =>
  paceFigures(
    { ...queue, startsInMinutes: 0 },
    { pendingTeams: teams, remainingMinutes: null, targetMinutes: queue.presentationMinutes },
  ).requiredMinutes;

/**
 * The time a team has for its FIRST presentation: until the first of its queues ends. The others
 * come after it, so in several challenges only this stays true whatever their lengths are.
 */
export const firstWithin = (minutesOfItsQueues: number[]) => Math.min(...minutesOfItsQueues);

export function thirdsOf(minutes: number) {
  const third = minutes / 3;
  return {
    early: { from: 0, to: third },
    middle: { from: third, to: 2 * third },
    late: { from: 2 * third, to: minutes },
  };
}

/** For the edition of the project `r`. */
const SUBMISSIONS_OPEN_SQL = `EXISTS (
  SELECT 1 FROM editions e
   WHERE e.event_key = r.event_key
     AND now() <= COALESCE(e.project_submissions_close_at, e.hacking_ends_at, 'infinity'))`;

/** The teams of each queue that may still submit, so they are not in it yet. */
export async function countDrafts(
  db: Queryable,
  queueGroupIds: number[],
): Promise<Map<number, number>> {
  const { rows } = await db.query<{ id: number; teams: number }>(
    `SELECT qgc.queue_group_id AS id, count(DISTINCT r.id)::int AS teams
       FROM queue_group_challenges qgc
       JOIN challenges c ON c.id = qgc.challenge_id
       JOIN project_challenges pc ON pc.challenge_id = c.id
       JOIN repos r ON r.id = pc.repo_id AND r.is_test_account = c.is_test_account
      WHERE qgc.queue_group_id = ANY($1::int[]) AND r.submission_status <> 'submitted'
        AND ${SUBMISSIONS_OPEN_SQL}
        AND NOT EXISTS (
              SELECT 1 FROM queue_entries qe
                JOIN queue_group_challenges other ON other.challenge_id = qe.challenge_id
               WHERE other.queue_group_id = qgc.queue_group_id AND qe.repo_id = r.id)
      GROUP BY qgc.queue_group_id`,
    [queueGroupIds],
  );
  return new Map(rows.map((row) => [row.id, row.teams]));
}

export interface TeamHours {
  firstWithin: number;
  queues: number;
}

/**
 * Counts what will be judged as far as it is known now: every project that entered the challenge,
 * drafts too while they can still be submitted, once per shared queue and without those done.
 */
export async function readTeamHours(
  db: Queryable,
  repoIds: number[],
): Promise<Map<number, TeamHours>> {
  const { rows } = await db.query<{ repo_id: number; groups: { id: number; teams: number }[] }>(
    `WITH own AS (
       SELECT DISTINCT pc.repo_id, qgc.queue_group_id
         FROM project_challenges pc
         JOIN queue_group_challenges qgc ON qgc.challenge_id = pc.challenge_id
        WHERE pc.repo_id = ANY($1::int[])
     ), entered AS (
       SELECT qgc.queue_group_id, count(DISTINCT r.id)::int AS teams
         FROM queue_group_challenges qgc
         JOIN challenges c ON c.id = qgc.challenge_id
         JOIN project_challenges pc ON pc.challenge_id = c.id
         JOIN repos r ON r.id = pc.repo_id AND r.is_test_account = c.is_test_account
        WHERE qgc.queue_group_id IN (SELECT queue_group_id FROM own)
          AND (r.submission_status = 'submitted' OR ${SUBMISSIONS_OPEN_SQL})
          AND NOT EXISTS (
                SELECT 1 FROM queue_entries done
                  JOIN queue_group_challenges other ON other.challenge_id = done.challenge_id
                 WHERE other.queue_group_id = qgc.queue_group_id AND done.repo_id = r.id
                   AND done.status IN ('in_room', 'presenting', 'completed', 'disqualified'))
        GROUP BY qgc.queue_group_id
     )
     SELECT own.repo_id,
            jsonb_agg(jsonb_build_object('id', own.queue_group_id, 'teams', COALESCE(entered.teams, 1)))
              AS groups
       FROM own LEFT JOIN entered ON entered.queue_group_id = own.queue_group_id
      GROUP BY own.repo_id`,
    [repoIds],
  );
  const teams = new Map(rows.flatMap((row) => row.groups.map((group) => [group.id, group.teams])));
  const estimates = await readQueueEstimates(db, [...teams.keys()]);
  const minutes = new Map(
    [...teams].map(([id, count]) => [id, queueMinutes(estimates.get(id)!.queue, count)]),
  );
  return new Map(
    rows.map((row) => [
      row.repo_id,
      {
        firstWithin: firstWithin(row.groups.map((group) => minutes.get(group.id)!)),
        queues: row.groups.length,
      },
    ]),
  );
}
