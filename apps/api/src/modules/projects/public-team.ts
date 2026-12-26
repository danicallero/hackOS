import type { Queryable } from "../../db/pool.js";
import { NAME_SHARED_SQL, SURNAME_SHARED_SQL } from "../../lib/shared-identity.js";
import { liveUserSql } from "../../lib/sql-predicates.js";

/**
 * H18: the names a visitor can read in the gallery for these projects, each person with every
 * form their choices allow (the name, and the full name when they share their surname).
 */
export async function publicTeamNames(
  db: Queryable,
  projectIds: readonly number[],
): Promise<string[]> {
  const { rows } = await db.query<{ name: string; full_name: string | null }>(
    `SELECT u.name, CASE WHEN ${SURNAME_SHARED_SQL}
                         THEN concat_ws(' ', u.name, u.surname) END AS full_name
       FROM submissions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN user_public_profiles p ON p.user_id = u.id
      WHERE s.repo_id = ANY($1::int[]) AND s.status = 'active' AND u.name IS NOT NULL
        AND ${liveUserSql()} AND ${NAME_SHARED_SQL}`,
    [projectIds],
  );
  return rows.flatMap(({ name, full_name }) => (full_name ? [full_name, name] : [name]));
}
