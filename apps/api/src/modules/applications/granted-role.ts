/** H8: derived from `application_grants_roles` so it cannot drift from what the form grants. */
export function grantedRoleNameSql(applicationRef: string, as: string): string {
  return `(SELECT r.name
          FROM application_grants_roles agr
          JOIN roles r ON r.id = agr.role_id AND r.deleted_at IS NULL
         WHERE agr.application_id = ${applicationRef}.id
         ORDER BY r.position DESC
         LIMIT 1) AS ${as}`;
}
