import type pg from "pg";
import { auditMany } from "../../lib/audit.js";
import type { AuditEntry } from "../../lib/audit-types.js";
import { assertActiveWildcardHolder, rolesGrantWildcard } from "./role-authority.js";

export interface RoleGrantContext {
  enterpriseId?: number;
}

/**
 * H8: call inside the domain event's transaction. `triggerEvent` is developer-authored
 * (TRIGGER_EVENTS), so it is not validated here.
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
 * H8: call inside the assigning transaction. `source = role_assigned:<id>` lets the revoke side
 * tell automatic grants from manual ones.
 */
export async function applyRoleAssignmentGrantRules(
  client: pg.PoolClient,
  userId: number,
  assignedRoleId: number,
  actorId: number | null = null,
): Promise<void> {
  await applyRoleAssignmentGrantRulesMany(client, [userId], assignedRoleId, actorId);
}

export async function applyRoleAssignmentGrantRulesMany(
  client: pg.PoolClient,
  userIds: readonly number[],
  assignedRoleId: number,
  actorId: number | null = null,
): Promise<void> {
  if (userIds.length === 0) return;
  const { rows: granted } = await client.query<{ user_id: number; role_id: number }>(
    `INSERT INTO user_roles (user_id, role_id, assigned_by, source)
     SELECT member.user_id, rule.role_id, $3::int, $4::text
       FROM unnest($1::int[]) AS member(user_id)
       CROSS JOIN (
         SELECT DISTINCT role_id FROM role_grant_rules
          WHERE source_role_id = $2 AND action = 'grant' AND enabled = true
            AND enterprise_id IS NULL
       ) rule
     ON CONFLICT DO NOTHING
     RETURNING user_id, role_id`,
    [userIds, assignedRoleId, actorId, `role_assigned:${assignedRoleId}`],
  );
  await auditMany(
    client,
    granted.map((row) => ({
      actorId,
      entityType: "role",
      entityId: row.role_id,
      action: "assign_user",
      source: "system",
      after: { userId: row.user_id, sourceRoleId: assignedRoleId },
    })),
  );
}

/**
 * H8: keeps a role the user holds manually or that another held role still implies. Unlike this,
 * applyRoleGrantRule's revoke removes the role whatever its `source`.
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
 * A user's removals stay sequential because an earlier cascade can delete the role that
 * justified a later one. Audit rows follow input order.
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
    // Deletions only shrink the holder set, so checking per wave equals checking per removal.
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
