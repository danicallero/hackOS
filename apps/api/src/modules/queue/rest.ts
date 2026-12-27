import type { Queryable } from "../../db/pool.js";
import { REPO_MEMBER_RELATION_SQL } from "./membership.js";

/**
 * H30: after a completed presentation, its team rests for `handoff_buffer_minutes` before any room
 * calls it. It follows people, like `findBusyMemberEntry`: another team sharing one of them rests
 * too. No-shows, disqualifications and teams sent back do not rest. 0 minutes turns it off.
 *
 * One row per resting team. Set-based, so readers join it once instead of asking team by team.
 * Real and synthetic teams never make each other rest (H54).
 */
export const RESTING_TEAMS_SQL = `
  SELECT team.repo_id,
         max(done.completed_at) + make_interval(mins => qs.handoff_buffer_minutes) AS rest_ends_at,
         array_remove(array_agg(DISTINCT leaver.user_id), NULL) AS member_ids
    FROM queue_settings qs
    JOIN queue_entries done
      ON done.event_key = current_edition()
     AND done.status = 'completed'
     AND done.completed_at > now() - make_interval(mins => qs.handoff_buffer_minutes)
    JOIN repos done_repo ON done_repo.id = done.repo_id
    LEFT JOIN (${REPO_MEMBER_RELATION_SQL}) leaver ON leaver.repo_id = done.repo_id
   CROSS JOIN LATERAL (
      SELECT done.repo_id
       UNION
      SELECT shared.repo_id
        FROM (${REPO_MEMBER_RELATION_SQL}) shared
       WHERE shared.user_id = leaver.user_id
    ) team
    JOIN repos resting_repo ON resting_repo.id = team.repo_id
                           AND resting_repo.is_test_account = done_repo.is_test_account
   WHERE qs.event_key = current_edition() AND qs.handoff_buffer_minutes > 0
   GROUP BY team.repo_id, qs.handoff_buffer_minutes`;

/** Uncorrelated, so a query resolves the resting teams once however many it checks. */
export const notRestingSql = (repoRef: string) =>
  `${repoRef} NOT IN (SELECT rest.repo_id FROM (${RESTING_TEAMS_SQL}) rest)`;

export interface TeamRest {
  members: string[];
  minutesLeft: number;
}

/**
 * Must run after the H30 occupancy check: a presentation completed between the two is then seen by
 * one or the other. Takes no lock.
 */
export async function findTeamRest(client: Queryable, repoId: number): Promise<TeamRest | null> {
  const { rows } = await client.query<{ members: string[]; minutes_left: number }>(
    `SELECT GREATEST(1, ceil(EXTRACT(EPOCH FROM (rest.rest_ends_at - now())) / 60))::int
              AS minutes_left,
            ARRAY(SELECT member.name FROM users member
                   WHERE member.id = ANY(rest.member_ids) AND member.name IS NOT NULL
                   ORDER BY member.name, member.id) AS members
       FROM (${RESTING_TEAMS_SQL}) rest
      WHERE rest.repo_id = $1`,
    [repoId],
  );
  const rest = rows[0];
  return rest ? { members: rest.members, minutesLeft: rest.minutes_left } : null;
}
