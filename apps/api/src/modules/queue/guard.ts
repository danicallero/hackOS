import type { Queryable } from "../../db/pool.js";
import { REPO_MEMBER_RELATION_SQL } from "./membership.js";

/**
 * H30 invariant: never call a team if any member is already `called`, `in_room` or
 * `presenting` in any room, including through another entry of the same repo.
 *
 * docs/product/rules.md §2: locking the candidate entry is not enough, since two rooms calling two repos
 * that share a member would both pass under read committed. Advisory locks on every member
 * id (ascending, so acquisition order is deadlock-free) serialize the check.
 *
 * A repo with no resolvable members would take no member lock, so the repo id is locked
 * too (separate namespace) and its own entries are checked directly.
 */
const H30_LOCK_NAMESPACE = 815_030;
const H30_REPO_LOCK_NAMESPACE = 815_031;

/** H30, H38, #931: an ineligible project is never called, but it is not "busy". */
export async function isRepoIneligibleForJudging(
  client: Queryable,
  repoId: number,
): Promise<boolean> {
  const { rows } = await client.query(`SELECT eligible FROM project_eligibility WHERE repo_id=$1`, [
    repoId,
  ]);
  return rows[0]?.eligible === false;
}

/** H30 */
export interface BusyMemberEntry {
  entryId: number;
  roomId: number | null;
  roomName: string | null;
  status: string;
}

/**
 * #931: occupancy only; eligibility is a call-time rule, so a move never reports an
 * ineligible team as busy.
 */
export async function findBusyMemberEntry(
  client: Queryable,
  repoId: number,
  opts: {
    excludeEntryId?: number | null;
    statuses?: readonly string[];
    fixtureMarker?: boolean;
  } = {},
): Promise<BusyMemberEntry | null> {
  const statuses = opts.statuses ?? ["called", "in_room", "presenting"];
  const fixtureMarker = opts.fixtureMarker ?? null;
  await client.query(`SELECT pg_advisory_xact_lock($1::int, $2::int)`, [
    H30_REPO_LOCK_NAMESPACE,
    repoId,
  ]);
  await client.query(
    `SELECT pg_advisory_xact_lock($1::int, members.user_id)
       FROM (
         SELECT DISTINCT user_id
           FROM (${REPO_MEMBER_RELATION_SQL}) repo_members
           JOIN users member_user ON member_user.id = repo_members.user_id
          WHERE repo_id = $2
            AND ($3::boolean IS NULL OR member_user.is_test_account = $3::boolean)
          ORDER BY user_id
       ) members`,
    [H30_LOCK_NAMESPACE, repoId, fixtureMarker],
  );
  const { rows } = await client.query<{
    entry_id: number;
    room_id: number | null;
    room_name: string | null;
    status: string;
  }>(
    `WITH repo_members AS (${REPO_MEMBER_RELATION_SQL}),
     candidate_members AS (
       SELECT user_id FROM repo_members
        WHERE repo_id = $1
          AND ($4::boolean IS NULL OR EXISTS (
            SELECT 1 FROM repos candidate_repo
             WHERE candidate_repo.id = $1
               AND candidate_repo.is_test_account = $4::boolean
          ))
     ),
     blocking AS (
       SELECT qe.id, qe.assigned_room_id, qe.status
         FROM candidate_members candidate
         JOIN repo_members active ON active.user_id = candidate.user_id
         JOIN queue_entries qe ON qe.repo_id = active.repo_id
                              AND qe.event_key = current_edition()
       UNION
       SELECT qe.id, qe.assigned_room_id, qe.status
         FROM queue_entries qe
        WHERE qe.repo_id = $1
     )
     SELECT b.id AS entry_id, b.assigned_room_id AS room_id, r.name AS room_name,
            b.status::text AS status
       FROM blocking b
       JOIN queue_entries qe ON qe.id = b.id
       JOIN repos active_repo ON active_repo.id = qe.repo_id
                              AND ($4::boolean IS NULL OR active_repo.is_test_account = $4::boolean)
       JOIN challenges active_challenge ON active_challenge.id = qe.challenge_id
                                      AND ($4::boolean IS NULL OR active_challenge.is_test_account = $4::boolean)
       LEFT JOIN rooms r ON r.id = b.assigned_room_id
      WHERE b.status = ANY($3::queue_status[])
        AND ($2::int IS NULL OR b.id <> $2::int)
      ORDER BY b.id
      LIMIT 1`,
    [repoId, opts.excludeEntryId ?? null, statuses, fixtureMarker],
  );
  const row = rows[0];
  return row
    ? { entryId: row.entry_id, roomId: row.room_id, roomName: row.room_name, status: row.status }
    : null;
}

/**
 * H30, H38: all repo locks (ascending) before all member locks (ascending), the same
 * global order as the single-repo guard, so no lock cycle can form.
 */
export async function findBusyMemberRepoIds(
  client: Queryable,
  repoIds: readonly number[],
  opts: { statuses?: readonly string[]; fixtureMarker?: boolean } = {},
): Promise<Set<number>> {
  const ids = [...new Set(repoIds)].sort((a, b) => a - b);
  if (ids.length === 0) return new Set();
  const statuses = opts.statuses ?? ["called", "in_room", "presenting"];
  const fixtureMarker = opts.fixtureMarker ?? null;
  await client.query(
    `SELECT pg_advisory_xact_lock($1::int, locked.id)
       FROM (SELECT unnest($2::int[]) AS id ORDER BY 1) locked`,
    [H30_REPO_LOCK_NAMESPACE, ids],
  );
  await client.query(
    `SELECT pg_advisory_xact_lock($1::int, members.user_id)
       FROM (
         SELECT DISTINCT repo_members.user_id
           FROM (${REPO_MEMBER_RELATION_SQL}) repo_members
           JOIN users member_user ON member_user.id = repo_members.user_id
          WHERE repo_members.repo_id = ANY($2::int[])
            AND ($3::boolean IS NULL OR member_user.is_test_account = $3::boolean)
          ORDER BY repo_members.user_id
       ) members`,
    [H30_LOCK_NAMESPACE, ids, fixtureMarker],
  );
  const { rows } = await client.query<{ repo_id: number }>(
    `WITH repo_members AS (${REPO_MEMBER_RELATION_SQL})
     SELECT cand.repo_id
       FROM unnest($1::int[]) AS cand(repo_id)
      WHERE EXISTS (
        SELECT 1
          FROM (
            SELECT active.repo_id AS blocking_repo_id
              FROM repo_members candidate
              JOIN repo_members active ON active.user_id = candidate.user_id
             WHERE candidate.repo_id = cand.repo_id
               AND ($3::boolean IS NULL OR EXISTS (
                 SELECT 1 FROM repos candidate_repo
                  WHERE candidate_repo.id = cand.repo_id
                    AND candidate_repo.is_test_account = $3::boolean
               ))
            UNION
            SELECT cand.repo_id
          ) blocking
          JOIN queue_entries qe ON qe.repo_id = blocking.blocking_repo_id
                               AND qe.event_key = current_edition()
          JOIN repos active_repo ON active_repo.id = qe.repo_id
                                 AND ($3::boolean IS NULL OR active_repo.is_test_account = $3::boolean)
          JOIN challenges active_challenge ON active_challenge.id = qe.challenge_id
                                         AND ($3::boolean IS NULL OR active_challenge.is_test_account = $3::boolean)
         WHERE qe.status = ANY($2::queue_status[])
      )`,
    [ids, statuses, fixtureMarker],
  );
  return new Set(rows.map((row) => Number(row.repo_id)));
}
