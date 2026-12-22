import { CAPABILITIES } from "@hackos/shared/capabilities";
import type pg from "pg";
import type { Queryable } from "../../db/pool.js";
import { createAuthorizationContext, getEffectiveCapabilities } from "../../lib/capabilities.js";
import { ConflictError, ForbiddenError } from "../../runtime/errors.js";

export type RoleGraphClient = pg.PoolClient;

// "HOS9": must differ from the retired permission-graph lock key (0x484f5338).
const ROLE_GRAPH_LOCK = 0x484f5339;

/**
 * Serializes changes that can alter role positions or role_capabilities.
 * Call this inside the surrounding transaction before reading or mutating
 * the role graph (H8; mirrors the old lockPermissionGraph, CLAUDE.md rule 6).
 */
export async function lockRoleGraph(client: RoleGraphClient): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock($1)`, [ROLE_GRAPH_LOCK]);
}

// H8: system:superadmin is managed only by server CLI scripts. The name only reserves that role;
// mutation lockout on existing roles keys off `roles.is_protected`.
export const SUPERADMIN_ROLE_NAME = "system:superadmin";

export function assertNotSuperadminRole(roleName: string): void {
  if (roleName === SUPERADMIN_ROLE_NAME) {
    throw new ForbiddenError(
      "system:superadmin is a reserved name and cannot be created or renamed to via the API",
      { roleName },
    );
  }
}

/** H8: applies to every actor, wildcard holders included. */
export function assertNotProtectedRole(role: { isProtected: boolean; name?: string }): void {
  if (role.isProtected) {
    throw new ForbiddenError(
      "This role is protected and can only be managed via server shell CLI scripts, never the API",
      { roleName: role.name },
    );
  }
}

export async function highestRolePosition(
  client: Queryable,
  userId: number,
): Promise<number | null> {
  const { rows } = await client.query(
    `SELECT MAX(r.position) AS position
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = $1 AND r.deleted_at IS NULL
        AND (ur.event_key IS NULL OR ur.event_key = current_edition())`,
    [userId],
  );
  const position = rows[0]?.position;
  return position === null || position === undefined ? null : Number(position);
}

/** H8: H54 removal bookkeeping needs the active filter off. */
async function resolveUserCapability(
  client: RoleGraphClient,
  userId: number,
  capability: string,
  requireActive: boolean,
): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT COALESCE(rc.state, 'inherit') AS state
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       JOIN users u ON u.id = ur.user_id
       LEFT JOIN role_capabilities rc ON rc.role_id = r.id AND rc.capability = $2
      WHERE ur.user_id = $1
        AND ($3::boolean = false OR (u.account_state = 'active' AND u.anonymized_at IS NULL))
        AND r.deleted_at IS NULL
        AND (ur.event_key IS NULL OR ur.event_key = current_edition())
      ORDER BY r.position DESC`,
    [userId, capability, requireActive],
  );
  for (const row of rows as { state: "allow" | "deny" | "inherit" }[]) {
    if (row.state === "allow") return true;
    if (row.state === "deny") return false;
  }
  return false;
}

export async function userResolvesCapability(
  client: RoleGraphClient,
  userId: number,
  capability: string,
): Promise<boolean> {
  return resolveUserCapability(client, userId, capability, true);
}

/** H54: the account_state flip in the same transaction must not mask a wildcard holder. */
export async function userResolvesCapabilityRegardlessOfState(
  client: RoleGraphClient,
  userId: number,
  capability: string,
): Promise<boolean> {
  return resolveUserCapability(client, userId, capability, false);
}

export async function requireWildcardRoleAuthority(
  client: RoleGraphClient,
  actorId: number,
): Promise<void> {
  if (!(await userResolvesCapability(client, actorId, CAPABILITIES.ADMIN_ALL))) {
    throw new ForbiddenError("Only an existing wildcard holder may mutate wildcard access");
  }
}

export async function roleGrantsWildcard(
  client: RoleGraphClient,
  roleId: number,
): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1
       FROM role_capabilities rc
       JOIN roles r ON r.id = rc.role_id
      WHERE rc.role_id = $1 AND rc.capability = $2 AND rc.state = 'allow' AND r.deleted_at IS NULL`,
    [roleId, CAPABILITIES.ADMIN_ALL],
  );
  return rows.length > 0;
}

export async function rolesGrantWildcard(
  client: RoleGraphClient,
  roleIds: readonly number[],
): Promise<boolean> {
  if (roleIds.length === 0) return false;
  const { rows } = await client.query(
    `SELECT 1
       FROM role_capabilities rc
       JOIN roles r ON r.id = rc.role_id
      WHERE rc.role_id = ANY($1::integer[]) AND rc.capability = $2 AND rc.state = 'allow'
        AND r.deleted_at IS NULL
      LIMIT 1`,
    [roleIds, CAPABILITIES.ADMIN_ALL],
  );
  return rows.length > 0;
}

/**
 * H8: strictly above, never equal, which blocks creating peers of one's own top role. For a
 * reorder, validate the new position.
 */
export async function requireRoleMutationAuthority(
  client: RoleGraphClient,
  actorId: number,
  targetPosition: number,
): Promise<void> {
  const actorHighest = await highestRolePosition(client, actorId);
  if (actorHighest === null || !(targetPosition < actorHighest)) {
    throw new ForbiddenError(
      "You may only manage roles positioned strictly below your own highest role",
      { targetPosition, actorHighest },
    );
  }
}

export async function assertActiveWildcardHolder(
  client: RoleGraphClient,
  excludedUserId?: number,
): Promise<void> {
  const { rows } = await client.query(
    `WITH candidate AS (
       SELECT ur.user_id, r.position, COALESCE(rc.state, 'inherit') AS state
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         JOIN users u ON u.id = ur.user_id
         LEFT JOIN role_capabilities rc ON rc.role_id = r.id AND rc.capability = $1
        WHERE u.account_state = 'active' AND u.anonymized_at IS NULL
          AND r.deleted_at IS NULL
          AND (ur.event_key IS NULL OR ur.event_key = current_edition())
          AND ($2::integer IS NULL OR ur.user_id <> $2)
     ), resolved AS (
       SELECT DISTINCT ON (user_id) user_id, state
         FROM candidate
        WHERE state <> 'inherit'
        ORDER BY user_id, position DESC
     )
     SELECT 1 FROM resolved WHERE state = 'allow' LIMIT 1`,
    [CAPABILITIES.ADMIN_ALL, excludedUserId ?? null],
  );
  if (rows.length === 0) {
    throw new ConflictError("Role changes must retain one active wildcard holder");
  }
}

export async function assertPossessesAll(
  client: RoleGraphClient,
  actorId: number,
  capabilities: readonly string[],
  message: string,
): Promise<void> {
  if (capabilities.length === 0) return;
  const effective = await getEffectiveCapabilities(createAuthorizationContext(actorId, client));
  if (effective.has(CAPABILITIES.ADMIN_ALL)) return;
  for (const capability of capabilities) {
    if (!effective.has(capability)) {
      throw new ForbiddenError(message, { capability, reason: "capability_possession" });
    }
  }
}

/**
 * H8: PERMISSIONS_MANAGE alone does not exempt. ALLOW and DENY both assert a decision; INHERIT
 * asserts nothing.
 */
export async function requireCapabilityPossessionForStateChange(
  client: RoleGraphClient,
  actorId: number,
  capabilities: { capability: string; state: "allow" | "deny" | "inherit" }[],
): Promise<void> {
  const toCheck = capabilities.filter((c) => c.state !== "inherit").map((c) => c.capability);
  await assertPossessesAll(
    client,
    actorId,
    toCheck,
    "You may only grant or deny a capability you currently possess yourself",
  );
}

/** H8: only the role's own ALLOW rows count, not the assignee's resulting set. */
export async function requireCapabilityPossessionForAssignment(
  client: RoleGraphClient,
  actorId: number,
  roleId: number,
): Promise<void> {
  const { rows } = await client.query(
    `SELECT rc.capability
       FROM roles r
       LEFT JOIN role_capabilities rc
         ON rc.role_id = r.id AND rc.state = 'allow'
      WHERE r.id = $1`,
    [roleId],
  );
  await assertPossessesAll(
    client,
    actorId,
    (rows as { capability: string | null }[])
      .filter((r): r is { capability: string } => r.capability !== null)
      .map((r) => r.capability),
    "You may only assign a role that grants capabilities you already possess yourself",
  );
}

/** Must fail on the same role, with the same error, as per-role calls in order. */
export async function requireRoleAssignmentAuthorityMany(
  client: RoleGraphClient,
  actorId: number,
  roles: readonly { id: number; position: number }[],
): Promise<void> {
  if (roles.length === 0) return;
  const actorHighest = await highestRolePosition(client, actorId);
  const { rows } = await client.query(
    `SELECT role_id, capability FROM role_capabilities
      WHERE role_id = ANY($1::integer[]) AND state = 'allow'`,
    [roles.map((role) => role.id)],
  );
  const allowByRole = new Map<number, string[]>();
  for (const row of rows as { role_id: number; capability: string }[]) {
    const list = allowByRole.get(Number(row.role_id)) ?? [];
    list.push(row.capability);
    allowByRole.set(Number(row.role_id), list);
  }
  let effective: Awaited<ReturnType<typeof getEffectiveCapabilities>> | null = null;
  for (const role of roles) {
    assertStrictlyBelow(role.position, actorHighest);
    const capabilities = allowByRole.get(role.id) ?? [];
    if (capabilities.length === 0) continue;
    effective ??= await getEffectiveCapabilities(createAuthorizationContext(actorId, client));
    if (effective.has(CAPABILITIES.ADMIN_ALL)) continue;
    assertCapabilitiesPossessed(effective, capabilities);
  }
}

function assertStrictlyBelow(targetPosition: number, actorHighest: number | null): void {
  if (actorHighest === null || !(targetPosition < actorHighest)) {
    throw new ForbiddenError(
      "You may only manage roles positioned strictly below your own highest role",
      { targetPosition, actorHighest },
    );
  }
}

function assertCapabilitiesPossessed(
  effective: ReadonlySet<string>,
  capabilities: readonly string[],
): void {
  for (const capability of capabilities) {
    if (!effective.has(capability)) {
      throw new ForbiddenError(
        "You may only assign a role that grants capabilities you already possess yourself",
        { capability, reason: "capability_possession" },
      );
    }
  }
}
