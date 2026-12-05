import { NotFoundError } from "../../lib/errors.js";
import {
  assertNotProtectedRole,
  lockRoleGraph,
  type RoleGraphClient,
  requireRoleAssignmentAuthorityMany,
  requireWildcardRoleAuthority,
  rolesGrantWildcard,
} from "./role-authority.js";

/**
 * Deferred invitation grants (H8, H10, H53) use the same role-graph lock and
 * wildcard-provenance rules whether the invitation is email-bound or
 * reusable. The invite/link `role_ids` column now holds `roles.id` values.
 *
 * Also enforces the protected-role CLI-only lockout (H8) here: without this
 * check, a wildcard ('*') holder who isn't the CLI operator themselves could
 * otherwise pre-assign a protected role (system:superadmin today) to a fresh
 * invitee through this deferred path and slip past every role-route's own
 * assertNotProtectedRole guard.
 */
export async function inviteContainsWildcardRole(
  client: RoleGraphClient,
  roleIds: readonly number[],
  { requireExisting = false }: { requireExisting?: boolean } = {},
): Promise<boolean> {
  if (roleIds.length === 0) return false;
  const { rows } = await client.query(
    `SELECT id, name, is_protected, deleted_at FROM roles WHERE id = ANY($1::integer[])`,
    [roleIds],
  );
  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  // Validate in the caller's order so the first offending role is reported.
  const present: number[] = [];
  for (const roleId of roleIds) {
    const row = byId.get(roleId);
    if (!row || (requireExisting && row.deleted_at !== null)) {
      if (requireExisting) throw new NotFoundError("Role not found", { roleId });
      continue;
    }
    assertNotProtectedRole({
      isProtected: row.is_protected as boolean,
      name: row.name as string,
    });
    present.push(roleId);
  }
  return rolesGrantWildcard(client, present);
}

/**
 * H8: a deferred assignment needs the same authority as a direct one.
 */
export async function requireInviteRoleAuthority(
  client: RoleGraphClient,
  actorId: number,
  roleIds: readonly number[],
  options?: { requireExisting?: boolean },
): Promise<boolean> {
  const containsWildcard = await inviteContainsWildcardRole(client, roleIds, options);
  if (containsWildcard) await requireWildcardRoleAuthority(client, actorId);
  if (roleIds.length > 0) {
    const { rows } = await client.query<{ id: number; position: number }>(
      `SELECT id, position FROM roles
        WHERE id = ANY($1::integer[]) AND deleted_at IS NULL
        ORDER BY array_position($1::integer[], id)`,
      [roleIds],
    );
    await requireRoleAssignmentAuthorityMany(client, actorId, rows);
  }
  return containsWildcard;
}

/**
 * A reusable staff link must result in at least one effective capability —
 * the visible role shown by identity is derived from assigned roles; this
 * check prevents a link that claims to create staff while granting no
 * operational access. A role's OWN direct ALLOW rows are enough here (the
 * link grants exactly these roles fresh — there's no other role in the
 * chain yet to inherit from).
 */
export async function roleIdsGrantCapability(
  client: RoleGraphClient,
  roleIds: readonly number[],
): Promise<boolean> {
  if (roleIds.length === 0) return false;
  const { rows } = await client.query(
    `SELECT 1 FROM role_capabilities WHERE role_id = ANY($1::integer[]) AND state = 'allow' LIMIT 1`,
    [roleIds],
  );
  return rows.length > 0;
}

export { lockRoleGraph };
