import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Queryable } from "../../db/pool.js";
import { createAuthorizationContext, getEffectiveCapabilities } from "../../lib/capabilities.js";
import { NotFoundError } from "../../runtime/errors.js";
import {
  assertNotProtectedRole,
  highestRolePosition,
  lockRoleGraph,
  type RoleGraphClient,
  requireRoleAssignmentAuthorityMany,
  requireWildcardRoleAuthority,
  rolesGrantWildcard,
} from "../access/role-authority.js";

/**
 * H8, H10, H53: without the protected-role check, a wildcard holder could pre-assign a protected
 * role that every role route refuses.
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
 * H8, H10: the roles `requireInviteRoleAuthority` would refuse, so a list can leave out the claim
 * token of an invite the reader could not have created. Deleted roles count: one can be restored.
 */
export async function rolesOutsideInviteAuthority(
  db: Queryable,
  actorId: number,
): Promise<number[]> {
  const highest = await highestRolePosition(db, actorId);
  const effective = await getEffectiveCapabilities(createAuthorizationContext(actorId, db));
  const { rows } = await db.query<{ id: number }>(
    `SELECT r.id FROM roles r
      WHERE r.is_protected OR $1::int IS NULL OR r.position >= $1
         OR (NOT $2::boolean AND EXISTS (
              SELECT 1 FROM role_capabilities rc
               WHERE rc.role_id = r.id AND rc.state = 'allow' AND rc.capability <> ALL($3::text[])))`,
    [highest, effective.has(CAPABILITIES.ADMIN_ALL), [...effective]],
  );
  return rows.map((row) => Number(row.id));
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
