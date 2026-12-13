import type pg from "pg";
import { type AuditEntry, auditMany } from "../../lib/audit.js";
import { assertActiveWildcardHolder, rolesGrantWildcard } from "./role-authority.js";

/**
 * Optional context a trigger event fired FOR — today, just the enterprise a
 * sponsor/judge event concerns. Passed through to the rule lookup so an
 * admin-configured rule can be scoped to that one enterprise instead of (or
 * in addition to) applying globally (H8).
 */
export interface RoleGrantContext {
  enterpriseId?: number;
}

/**
 * Generic automatic role grant/revoke rules (H8), decoupled from any
 * specific domain: `role_grant_rules` maps a `trigger_event` string to one
 * or more (role, action) pairs, each optionally scoped to a single
 * `enterprise_id` (NULL = applies to every occurrence of that trigger). Call
 * this from the SAME transaction as the domain event it's reacting to (e.g.
 * sponsors/service.ts's addEnterpriseMember/addEnterpriseJudge,
 * identity/routes/invites.ts's sponsor-invite acceptance branch) instead of
 * writing to user_roles ad hoc at each call site — every automatic grant
 * routes through here so the rule table stays the single source of "what
 * triggers what". Pass `context.enterpriseId` whenever the event concerns a
 * specific enterprise so both a global AND an enterprise-scoped rule for the
 * same trigger_event can match and both apply.
 *
 * `triggerEvent` should always be one of TRIGGER_EVENTS
 * (packages/shared/src/role-grant-triggers.ts) — the admin-facing CRUD
 * routes validate against that registry, but this function itself trusts
 * its caller since every call site here is developer-authored, not
 * user-supplied.
 */
export async function applyRoleGrantRule(
  client: pg.PoolClient,
  userId: number,
  triggerEvent: string,
  actorId: number | null = null,
  context: RoleGrantContext = {},
): Promise<void> {
  const { rows } = await client.query(
    `SELECT id, role_id, action FROM role_grant_rules
      WHERE trigger_event = $1 AND enabled = true
        AND (enterprise_id IS NULL OR enterprise_id = $2)`,
    [triggerEvent, context.enterpriseId ?? null],
  );
  const rules = rows as { id: number; role_id: number; action: "grant" | "revoke" }[];
  const grantRoleIds = rules.filter((rule) => rule.action === "grant").map((rule) => rule.role_id);
  const revokeRoleIds = rules
    .filter((rule) => rule.action === "revoke")
    .map((rule) => rule.role_id);
  const entries: AuditEntry[] = [];
  if (grantRoleIds.length > 0) {
    const { rows: granted } = await client.query(
      `INSERT INTO user_roles (user_id, role_id, assigned_by, source)
       SELECT $1::int, role_id, $3::int, $4::text FROM unnest($2::int[]) AS t(role_id)
       ON CONFLICT DO NOTHING
       RETURNING role_id`,
      [userId, grantRoleIds, actorId, triggerEvent],
    );
    for (const row of granted as { role_id: number }[]) {
      entries.push({
        actorId,
        entityType: "role",
        entityId: row.role_id,
        action: "assign_user",
        source: "system",
        after: { userId, triggerEvent },
      });
    }
  }
  if (revokeRoleIds.length > 0) {
    const { rows: revoked } = await client.query(
      `DELETE FROM user_roles
        WHERE user_id = $1 AND role_id = ANY($2::int[])
          AND (event_key = current_edition() OR event_key IS NULL)
        RETURNING role_id`,
      [userId, revokeRoleIds],
    );
    for (const row of revoked as { role_id: number }[]) {
      entries.push({
        actorId,
        entityType: "role",
        entityId: row.role_id,
        action: "remove_user",
        source: "system",
        before: { userId, triggerEvent },
      });
    }
  }
  await auditMany(client, entries);
}

/**
 * Role-assignment-as-trigger side of role_grant_rules (H8): a rule may fire
 * off ANOTHER role being assigned/removed instead of a domain trigger_event
 * — `source_role_id` is the admin-chosen "which role" parameter, so unlike
 * applyRoleGrantRule above (a fixed, developer-defined trigger_event string)
 * this reads `source_role_id = assignedRoleId` instead. Call this from the
 * SAME transaction as the role assignment it's reacting to
 * (identity/routes/roles.ts's POST .../users/:userId), immediately after the
 * INSERT into user_roles for `assignedRoleId` succeeds.
 *
 * Only `action = 'grant'` rows apply here — grant is unconditional (mirrors
 * applyRoleGrantRule: ON CONFLICT DO NOTHING, so re-assigning an already-held
 * source role is a no-op). The `source` column on the resulting user_roles
 * row is `role_assigned:<sourceRoleId>` so applyRoleAssignmentRevokeRules can
 * later tell an automatic grant apart from a manual one when deciding
 * whether it's still safe to revoke. All rules act on the scoped edition
 * (protected roles are global).
 */
export async function applyRoleAssignmentGrantRules(
  client: pg.PoolClient,
  userId: number,
  assignedRoleId: number,
  actorId: number | null = null,
): Promise<void> {
  const { rows } = await client.query(
    `SELECT id, role_id FROM role_grant_rules
      WHERE source_role_id = $1 AND action = 'grant' AND enabled = true
        AND enterprise_id IS NULL`,
    [assignedRoleId],
  );
  if (rows.length === 0) return;
  const { rows: granted } = await client.query(
    `INSERT INTO user_roles (user_id, role_id, assigned_by, source)
     SELECT $1::int, role_id, $3::int, $4::text FROM unnest($2::int[]) AS t(role_id)
     ON CONFLICT DO NOTHING
     RETURNING role_id`,
    [
      userId,
      (rows as { role_id: number }[]).map((rule) => rule.role_id),
      actorId,
      `role_assigned:${assignedRoleId}`,
    ],
  );
  await auditMany(
    client,
    (granted as { role_id: number }[]).map((row) => ({
      actorId,
      entityType: "role",
      entityId: row.role_id,
      action: "assign_user",
      source: "system",
      after: { userId, sourceRoleId: assignedRoleId },
    })),
  );
}

/**
 * The removal-side counterpart of applyRoleAssignmentGrantRules: when
 * `removedRoleId` is removed from a user, revoke every role an ENABLED
 * `action = 'revoke'` rule keyed on that source role names — but ONLY if no
 * OTHER currently-held role of the user still justifies it, i.e. either
 * another role the user still holds has its own enabled grant-type rule
 * targeting the same role, or the user's row for that role was assigned
 * `source = 'manual'` (an admin gave it to them directly, for an unrelated
 * reason) — either path means blindly revoking would strip access the user
 * still has a legitimate claim to. applyRoleGrantRule's revoke branch above
 * has neither guard: it removes the role whatever its `source`. Its callers
 * (sponsor/judge unlink) fire it only once the last such relationship of the
 * current edition is gone.
 */
export async function applyRoleAssignmentRevokeRules(
  client: pg.PoolClient,
  userId: number,
  removedRoleId: number,
  actorId: number | null = null,
): Promise<void> {
  await applyRoleAssignmentRevokeRulesMany(client, [{ userId, removedRoleId }], actorId);
}

export interface RoleRemoval {
  userId: number;
  removedRoleId: number;
}

/**
 * Batched applyRoleAssignmentRevokeRules with the result of running it for
 * each removal in order. Removals of different users never interact, so each
 * wave takes the next removal of every user in one statement; a user's own
 * removals stay sequential because an earlier cascade can delete a role that
 * justified a later removal's target. Audit rows follow input order.
 */
export async function applyRoleAssignmentRevokeRulesMany(
  client: pg.PoolClient,
  removals: readonly RoleRemoval[],
  actorId: number | null = null,
): Promise<void> {
  if (removals.length === 0) return;
  const waves: { idx: number; removal: RoleRemoval }[][] = [];
  const waveOfUser = new Map<number, number>();
  removals.forEach((removal, idx) => {
    const wave = waveOfUser.get(removal.userId) ?? 0;
    waveOfUser.set(removal.userId, wave + 1);
    const entry = { idx, removal };
    if (wave === waves.length) waves.push([entry]);
    else waves[wave]?.push(entry);
  });
  const revoked: { idx: number; userId: number; roleId: number; removedRoleId: number }[] = [];
  for (const wave of waves) {
    // One DELETE applies the per-target guards: not held manually, and no other
    // held role still carries an enabled grant rule for the same target.
    const { rows } = await client.query<{ idx: number; user_id: number; role_id: number }>(
      `DELETE FROM user_roles ur
        USING unnest($1::int[], $2::int[], $3::int[]) AS removal(idx, user_id, removed_role_id)
         JOIN role_grant_rules rule ON rule.source_role_id = removal.removed_role_id
        WHERE ur.user_id = removal.user_id
          AND (ur.event_key = current_edition() OR ur.event_key IS NULL)
          AND ur.role_id = rule.role_id
          AND rule.action = 'revoke' AND rule.enabled = true
          AND rule.enterprise_id IS NULL
          AND ur.source IS DISTINCT FROM 'manual'
          AND NOT EXISTS (
            SELECT 1
              FROM user_roles held
              JOIN role_grant_rules rr ON rr.source_role_id = held.role_id
             WHERE held.user_id = removal.user_id
               AND (held.event_key = current_edition() OR held.event_key IS NULL)
               AND held.role_id <> removal.removed_role_id
               AND rr.role_id = ur.role_id
               AND rr.action = 'grant'
               AND rr.enabled = true
               AND rr.enterprise_id IS NULL
          )
        RETURNING removal.idx, ur.user_id, ur.role_id`,
      [
        wave.map((entry) => entry.idx),
        wave.map((entry) => entry.removal.userId),
        wave.map((entry) => entry.removal.removedRoleId),
      ],
    );
    // Deletions only shrink the holder set, so a violation after any wave
    // implies one after the last: checking per wave is equivalent to per removal.
    if (
      await rolesGrantWildcard(
        client,
        rows.map((row) => row.role_id),
      )
    ) {
      await assertActiveWildcardHolder(client);
    }
    for (const row of rows) {
      revoked.push({
        idx: row.idx,
        userId: row.user_id,
        roleId: row.role_id,
        removedRoleId: removals[row.idx]?.removedRoleId as number,
      });
    }
  }
  revoked.sort((a, b) => a.idx - b.idx);
  await auditMany(
    client,
    revoked.map((row) => ({
      actorId,
      entityType: "role",
      entityId: row.roleId,
      action: "remove_user",
      source: "system",
      before: { userId: row.userId, sourceRoleId: row.removedRoleId },
    })),
  );
}
