import type { Queryable } from "../../db/pool.js";

/**
 * H18: the names a visitor can read in the gallery for these projects, each person with every
 * form their choices allow (the name, and the full name when they share their surname).
 */
export async function publicTeamNames(
  db: Queryable,
  projectIds: readonly number[],
): Promise<string[]> {
  const { rows } = await db.query<{ name: string; full_name: string | null }>(
    `SELECT u.name, CASE WHEN p.directory_visible AND p.show_surname AND p.consented_at IS NOT NULL
                         THEN concat_ws(' ', u.name, u.surname) END AS full_name
       FROM submissions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN user_public_profiles p ON p.user_id = u.id
      WHERE s.repo_id = ANY($1::int[]) AND s.status = 'active' AND u.name IS NOT NULL
        AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.gallery_show_name`,
    [projectIds],
  );
  return rows.flatMap(({ name, full_name }) => (full_name ? [full_name, name] : [name]));
}
