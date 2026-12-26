import type { Queryable } from "../../db/pool.js";

/**
 * H8, H11: who keeps a role from this form once it is deleted. Grants can change after people
 * confirm, and two forms can grant one role, so the form counts as its origin when the person
 * confirmed here and no other form explains it, or when it still grants the role.
 */
export async function rolesKeptOnDelete(
  db: Queryable,
  applicationId: number,
): Promise<{ id: number; name: string; people: number }[]> {
  const { rows } = await db.query<{ id: number; name: string; people: number }>(
    `SELECT role.id, role.name, count(*)::int AS people
       FROM application_responses r
       JOIN applications a ON a.id = r.application_id
       JOIN users u ON u.id = r.user_id AND u.is_test_account = false
       JOIN user_roles ur ON ur.user_id = r.user_id AND ur.event_key = a.event_key
        AND ur.source = 'application_confirmed'
       JOIN roles role ON role.id = ur.role_id AND role.deleted_at IS NULL
      CROSS JOIN LATERAL (
        SELECT EXISTS (
                 SELECT 1 FROM application_grants_roles g
                  WHERE g.application_id = a.id AND g.role_id = ur.role_id
               ) AS here,
               EXISTS (
                 SELECT 1 FROM application_responses o
                   JOIN applications oa ON oa.id = o.application_id
                    AND oa.event_key = a.event_key
                   JOIN application_grants_roles og ON og.application_id = o.application_id
                    AND og.role_id = ur.role_id
                  WHERE o.user_id = r.user_id AND o.status = 'confirmed'
                    AND o.application_id <> a.id
               ) AS elsewhere
      ) granted
      WHERE a.id = $1
        AND ((r.status = 'confirmed' AND (granted.here OR NOT granted.elsewhere))
             OR (granted.here AND NOT granted.elsewhere))
      GROUP BY role.id
      ORDER BY role.position DESC`,
    [applicationId],
  );
  return rows;
}

/** H8: derived from `application_grants_roles` so it cannot drift from what the form grants. */
export function grantedRoleNameSql(applicationRef: string, as: string): string {
  return `(SELECT r.name
          FROM application_grants_roles agr
          JOIN roles r ON r.id = agr.role_id AND r.deleted_at IS NULL
         WHERE agr.application_id = ${applicationRef}.id
         ORDER BY r.position DESC
         LIMIT 1) AS ${as}`;
}
