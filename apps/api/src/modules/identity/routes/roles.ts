import { ALL_CAPABILITIES, CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type pg from "pg";
import { z } from "zod";
import { pool, withTransaction } from "../../../db/pool.js";
import { audit, auditMany } from "../../../lib/audit.js";
import {
  assertKnownCapabilities,
  getRequestAuthorizationContext,
  requireAnyCapability,
  requireCapability,
  userHasCapability,
} from "../../../lib/capabilities.js";
import { idempotencyGuard } from "../../../lib/idempotency.js";
import { routeAccessConfig as routeAccess } from "../../../lib/route-policy.js";
import { broadcast } from "../../../lib/sse.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../runtime/errors.js";
import { REVIEW_FIXTURE_ROLES } from "../../access/review-fixture-roles.js";
import {
  assertActiveWildcardHolder,
  assertNotProtectedRole,
  assertNotSuperadminRole,
  lockRoleGraph,
  requireCapabilityPossessionForAssignment,
  requireCapabilityPossessionForStateChange,
  requireRoleMutationAuthority,
  requireWildcardRoleAuthority,
  roleGrantsWildcard,
} from "../../access/role-authority.js";
import {
  applyRoleAssignmentGrantRules,
  applyRoleAssignmentGrantRulesMany,
  applyRoleAssignmentRevokeRules,
} from "../../access/role-grants.js";
import { reconcileTicketAccess, reconcileTicketAccessMany } from "../../wallet/tickets.js";
import { enqueueWalletSync } from "../../wallet/wallet-sync-queue.js";
import { getPermissionGroupTemplate, PERMISSION_GROUP_TEMPLATES } from "../templates.js";

/**
 * H8: every mutation of a protected role is refused for every actor; creation also refuses the
 * reserved superadmin name.
 */

const manage = requireCapability(CAPABILITIES.PERMISSIONS_MANAGE);
const manageWithIdempotency = [manage, idempotencyGuard];
const readRoles = requireAnyCapability(
  CAPABILITIES.PERMISSIONS_MANAGE,
  CAPABILITIES.INVITES_MANAGE,
);

const manageAccess = routeAccess({
  kind: "capability",
  capability: CAPABILITIES.PERMISSIONS_MANAGE,
});
// H8: the role catalog is global, so authority resolves in the current edition; a past-edition
// role must not grant rights over current ones (docs/multi-edition-plan.md).
const manageCatalogueAccess = routeAccess({
  kind: "capability",
  capability: CAPABILITIES.PERMISSIONS_MANAGE,
  edition: "current",
});
const roleUserParams = z.object({
  roleId: z.coerce.number().int(),
  userId: z.coerce.number().int(),
});

const permissionState = z.enum(["allow", "deny", "inherit"]);
const roleIdParams = z.object({ roleId: z.coerce.number().int() });

const roleResponse = z.object({
  id: z.number(),
  name: z.string(),
  position: z.number(),
  isVisible: z.boolean(),
  eventAccess: z.boolean(),
  isProtected: z.boolean(),
  isSeeded: z.boolean(),
  seedKey: z.string().nullable(),
  capabilities: z.array(z.object({ capability: z.string(), state: permissionState })),
  memberIds: z.array(z.number()),
  deletedAt: z.string().nullable(),
});

const seedDiffEntry = z.object({
  capability: z.string(),
  current: permissionState,
  default: permissionState,
});

const seedDiffResponse = z.object({
  isSeeded: z.boolean(),
  hasDrifted: z.boolean(),
  diff: z.array(seedDiffEntry),
  eventAccess: z.object({ current: z.boolean(), default: z.boolean() }).nullable(),
});

async function loadRoles(db: pg.Pool | pg.PoolClient, roleIds: number[]) {
  if (roleIds.length === 0) return [];
  const { rows } = await db.query(`SELECT * FROM roles WHERE id = ANY($1::int[])`, [roleIds]);
  const caps = await db.query(
    `SELECT role_id, capability, state FROM role_capabilities
      WHERE role_id = ANY($1::int[]) ORDER BY capability`,
    [roleIds],
  );
  const members = await db.query(
    `SELECT ur.role_id, ur.user_id
       FROM user_roles ur
       JOIN users u ON u.id = ur.user_id
      WHERE ur.role_id = ANY($1::int[])
        AND (ur.event_key IS NULL OR ur.event_key = current_edition())
        AND u.account_state = 'active'
        AND u.anonymized_at IS NULL
        AND u.is_test_account = false
      ORDER BY ur.user_id`,
    [roleIds],
  );
  const rolesById = new Map(rows.map((row) => [row.id as number, row]));
  const capsByRole = new Map<
    number,
    { capability: string; state: "allow" | "deny" | "inherit" }[]
  >();
  for (const { role_id, capability, state } of caps.rows) {
    const group = capsByRole.get(role_id) ?? [];
    group.push({ capability, state });
    capsByRole.set(role_id, group);
  }
  const membersByRole = new Map<number, number[]>();
  for (const { role_id, user_id } of members.rows) {
    const group = membersByRole.get(role_id) ?? [];
    group.push(user_id);
    membersByRole.set(role_id, group);
  }
  return roleIds.map((roleId) => {
    const role = rolesById.get(roleId);
    if (!role) throw new NotFoundError("Role not found", { roleId });
    return {
      id: role.id as number,
      name: role.name as string,
      position: role.position as number,
      isVisible: role.is_visible as boolean,
      eventAccess: role.event_access as boolean,
      isProtected: role.is_protected as boolean,
      isSeeded: role.is_seeded as boolean,
      seedKey: role.seed_key as string | null,
      capabilities: capsByRole.get(roleId) ?? [],
      memberIds: membersByRole.get(roleId) ?? [],
      deletedAt: role.deleted_at ? new Date(role.deleted_at).toISOString() : null,
    };
  });
}

async function loadRole(db: pg.Pool | pg.PoolClient, roleId: number) {
  const role = (await loadRoles(db, [roleId]))[0];
  if (!role) throw new NotFoundError("Role not found", { roleId });
  return role;
}

interface TicketChanges {
  userIds: number[];
  voidedPassIds: number[];
}

const NO_TICKET_CHANGES: TicketChanges = { userIds: [], voidedPassIds: [] };

async function reconcileRoleMembers(client: pg.PoolClient, roleId: number): Promise<TicketChanges> {
  const { rows } = await client.query<{ user_id: number }>(
    `SELECT DISTINCT ur.user_id
       FROM user_roles ur
       JOIN users u ON u.id = ur.user_id
      WHERE ur.role_id = $1
        AND (ur.event_key IS NULL OR ur.event_key = current_edition())
        AND u.account_state = 'active'
        AND u.anonymized_at IS NULL
      ORDER BY ur.user_id`,
    [roleId],
  );
  const userIds = rows.map((row) => Number(row.user_id));
  return { userIds, voidedPassIds: await reconcileTicketAccessMany(client, userIds) };
}

async function publishTicketChanges(changes: TicketChanges): Promise<void> {
  await Promise.all(
    [...new Set(changes.userIds)].map((userId) =>
      broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.LOGISTICS_WALLET_PASS_UPDATED, {
        purpose: "ticket",
        status: "updated",
      }),
    ),
  );
  if (changes.voidedPassIds.length > 0) {
    await enqueueWalletSync([...new Set(changes.voidedPassIds)]);
  }
}

async function announceRoleChange(roleId?: number, affectedUserIds: number[] = []): Promise<void> {
  const memberIds =
    roleId == null
      ? []
      : (
          await pool.query<{ user_id: number }>(
            `SELECT DISTINCT ur.user_id
             FROM user_roles ur
             JOIN users u ON u.id = ur.user_id
            WHERE ur.role_id = $1
              AND (ur.event_key IS NULL OR ur.event_key = current_edition())
              AND u.account_state = 'active'
              AND u.anonymized_at IS NULL`,
            [roleId],
          )
        ).rows.map((row) => row.user_id);

  await Promise.all([
    broadcast(SSE_TOPICS.IDENTITY, EVENTS.DOMAIN_CHANGED, {}),
    ...[...new Set([...memberIds, ...affectedUserIds])].map((userId) =>
      broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.USER_SESSION_CHANGED, {}),
    ),
  ]);
}

export function registerRoleRoutes(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.get(
    "/api/role-templates",
    {
      preHandler: manage,
      config: manageAccess,
      schema: {
        summary: "List role-creation templates",
        description:
          "Returns the stable H8 template catalog used to prefill a new role's capabilities. Labels/descriptions are message keys for the client i18n catalog.",
        response: {
          200: z.array(
            z.object({
              key: z.string(),
              labelKey: z.string(),
              descriptionKey: z.string(),
              capabilities: z.array(z.string()),
            }),
          ),
        },
      },
    },
    async () =>
      PERMISSION_GROUP_TEMPLATES.map((template) => ({
        ...template,
        capabilities: [...template.capabilities],
      })),
  );

  api.get(
    "/api/roles",
    {
      preHandler: readRoles,
      config: routeAccess({
        kind: "capability",
        anyOf: [CAPABILITIES.PERMISSIONS_MANAGE, CAPABILITIES.INVITES_MANAGE],
      }),
      schema: {
        summary: "List roles by position",
        description:
          "Lists non-deleted roles highest-position first (H8), excluding the dedicated internal Store-review operator roles from both active and deleted catalogs. seedKey identifies a default role whatever its name, and is null for any other. Each role's memberIds contains active, non-anonymized real accounts only; synthetic Store-review fixtures are excluded. Invitation managers get this same read access to choose deferred role pre-assignments; only PERMISSIONS_MANAGE can mutate. Pass includeDeleted=true (PERMISSIONS_MANAGE only) to ALSO list soft-deleted roles, scoped to is_seeded=true ones only — the trash/restore panel only ever offers back roles from the seeded default catalog, never a custom role an admin created and later deleted. Non-deleted roles in the response are unaffected by this scoping.",
        querystring: z.object({ includeDeleted: z.coerce.boolean().default(false) }),
        response: { 200: z.array(roleResponse) },
      },
    },
    async (req) => {
      const includeDeleted =
        req.query.includeDeleted &&
        (await userHasCapability(
          getRequestAuthorizationContext(req),
          CAPABILITIES.PERMISSIONS_MANAGE,
        ));
      const { rows } = await pool.query(
        `SELECT id FROM roles
          WHERE (deleted_at IS NULL OR ($1 AND is_seeded))
            AND NOT (name = ANY($2::text[]))
          ORDER BY position DESC`,
        [includeDeleted, Object.values(REVIEW_FIXTURE_ROLES).map((role) => role.name)],
      );
      return loadRoles(
        pool,
        rows.map((row: { id: number }) => row.id),
      );
    },
  );

  api.get(
    "/api/roles/:roleId",
    {
      preHandler: manage,
      config: manageAccess,
      schema: {
        summary: "Read a role",
        description:
          "Full role definition with its capabilities, for PERMISSIONS_MANAGE holders (H8).",
        params: roleIdParams,
        response: { 200: roleResponse },
      },
    },
    async (req) => loadRole(pool, req.params.roleId),
  );

  api.post(
    "/api/roles",
    {
      preHandler: manageWithIdempotency,
      config: manageCatalogueAccess,
      schema: {
        summary: "Create a role",
        description:
          "Creates a role at an explicit position strictly below the actor's own highest role (H8). Optionally seeded from an H8 template's capability set, or from an explicit tri-state capability list.",
        body: z.object({
          name: z.string().min(1).max(200),
          position: z.number().int(),
          isVisible: z.boolean().default(true),
          eventAccess: z.boolean().default(false),
          templateKey: z.string().min(1).max(120).optional(),
          capabilities: z
            .array(z.object({ capability: z.string().min(1), state: permissionState }))
            .default([]),
        }),
        response: { 201: roleResponse },
      },
    },
    async (req, reply) => {
      const { name, position, isVisible, eventAccess, templateKey } = req.body;
      assertNotSuperadminRole(name);
      let capabilities = req.body.capabilities;
      if (templateKey) {
        const template = getPermissionGroupTemplate(templateKey);
        if (!template) throw new NotFoundError("Role template not found", { templateKey });
        capabilities = template.capabilities.map((capability) => ({
          capability,
          state: "allow" as const,
        }));
      }
      assertKnownCapabilities(capabilities.map((c) => c.capability));
      const role = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const actorId = req.userId as number;
        await requireRoleMutationAuthority(client, actorId, position);
        if (
          capabilities.some((c) => c.capability === CAPABILITIES.ADMIN_ALL && c.state === "allow")
        ) {
          await requireWildcardRoleAuthority(client, actorId);
        }
        const { rows: existing } = await client.query(`SELECT id FROM roles WHERE name = $1`, [
          name,
        ]);
        if (existing.length > 0) {
          throw new ConflictError("A role with this name already exists", { name });
        }
        const { rows } = await client.query(
          `INSERT INTO roles (name, position, is_visible, event_access)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [name, position, isVisible, eventAccess],
        );
        const roleId = rows[0].id as number;
        await client.query(
          `INSERT INTO role_capabilities (role_id, capability, state)
           SELECT $1::int, capability, state::public.permission_state FROM unnest($2::text[], $3::text[]) AS t(capability, state)`,
          [roleId, capabilities.map((c) => c.capability), capabilities.map((c) => c.state)],
        );
        const created = await loadRole(client, roleId);
        await audit(client, {
          actorId,
          entityType: "role",
          entityId: roleId,
          action: "create",
          source: "admin",
          after: created,
        });
        return created;
      });
      await announceRoleChange();
      return reply.code(201).send(role);
    },
  );

  api.patch(
    "/api/roles/:roleId",
    {
      preHandler: manageWithIdempotency,
      config: manageCatalogueAccess,
      schema: {
        summary: "Rename or toggle visibility of a role",
        description:
          "Updates a role's name, public visibility, and independent event-access entitlement (H8/H15). A role's public display label — badges, wallet passes, scanner UI, stats — is simply its name; eventAccess controls whether holders can use the event app and receive an entrance ticket.",
        params: roleIdParams,
        body: z.object({
          name: z.string().min(1).max(200).optional(),
          isVisible: z.boolean().optional(),
          eventAccess: z.boolean().optional(),
        }),
        response: { 200: roleResponse },
      },
    },
    async (req) => {
      const { roleId } = req.params;
      const result = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const before = await loadRole(client, roleId);
        assertNotProtectedRole(before);
        await requireRoleMutationAuthority(client, req.userId as number, before.position);
        const name = req.body.name ?? before.name;
        assertNotSuperadminRole(name);
        const isVisible = req.body.isVisible ?? before.isVisible;
        const eventAccess = req.body.eventAccess ?? before.eventAccess;
        await client.query(
          `UPDATE roles SET name = $2, is_visible = $3, event_access = $4 WHERE id = $1`,
          [roleId, name, isVisible, eventAccess],
        );
        const ticketChanges =
          eventAccess === before.eventAccess
            ? NO_TICKET_CHANGES
            : await reconcileRoleMembers(client, roleId);
        await audit(client, {
          actorId: req.userId,
          entityType: "role",
          entityId: roleId,
          action: "update",
          source: "admin",
          before: {
            name: before.name,
            isVisible: before.isVisible,
            eventAccess: before.eventAccess,
          },
          after: { name, isVisible, eventAccess },
        });
        return { role: await loadRole(client, roleId), ticketChanges };
      });
      await publishTicketChanges(result.ticketChanges);
      await announceRoleChange(roleId, result.ticketChanges.userIds);
      return result.role;
    },
  );

  api.patch(
    "/api/roles/:roleId/position",
    {
      preHandler: manageWithIdempotency,
      config: manageCatalogueAccess,
      schema: {
        summary: "Reorder a role",
        description:
          "Moves a role to an explicit new position (H8). Both the role's current and new position must sit strictly below the actor's own highest role; a position already in use 409s so the client can retry with a different gap value.",
        params: roleIdParams,
        body: z.object({ position: z.number().int() }),
        response: { 200: roleResponse },
      },
    },
    async (req) => {
      const { roleId } = req.params;
      const role = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const actorId = req.userId as number;
        const before = await loadRole(client, roleId);
        assertNotProtectedRole(before);
        await requireRoleMutationAuthority(client, actorId, before.position);
        await requireRoleMutationAuthority(client, actorId, req.body.position);
        const { rows: collision } = await client.query(
          `SELECT id FROM roles WHERE position = $1 AND id <> $2`,
          [req.body.position, roleId],
        );
        if (collision.length > 0) {
          throw new ConflictError("Another role already occupies this position", {
            position: req.body.position,
          });
        }
        await client.query(`UPDATE roles SET position = $2 WHERE id = $1`, [
          roleId,
          req.body.position,
        ]);
        await audit(client, {
          actorId,
          entityType: "role",
          entityId: roleId,
          action: "reorder",
          source: "admin",
          before: { position: before.position },
          after: { position: req.body.position },
        });
        return loadRole(client, roleId);
      });
      await announceRoleChange(roleId);
      return role;
    },
  );

  api.put(
    "/api/roles/:roleId/capabilities",
    {
      preHandler: manageWithIdempotency,
      config: manageCatalogueAccess,
      schema: {
        summary: "Replace a role's tri-state capability grants",
        description:
          "Replaces every explicit ALLOW/DENY/INHERIT row for this role (H8). A capability omitted from the body reverts to the implicit INHERIT default.",
        params: roleIdParams,
        body: z.object({
          capabilities: z.array(
            z.object({ capability: z.string().min(1), state: permissionState }),
          ),
        }),
        response: { 200: roleResponse },
      },
    },
    async (req) => {
      const { roleId } = req.params;
      assertKnownCapabilities(req.body.capabilities.map((c) => c.capability));
      const result = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const actorId = req.userId as number;
        const before = await loadRole(client, roleId);
        assertNotProtectedRole(before);
        await requireRoleMutationAuthority(client, actorId, before.position);
        // H8
        await requireCapabilityPossessionForStateChange(client, actorId, req.body.capabilities);
        const introducesWildcard = req.body.capabilities.some(
          (c) => c.capability === CAPABILITIES.ADMIN_ALL && c.state === "allow",
        );
        const hadWildcard = await roleGrantsWildcard(client, roleId);
        if (introducesWildcard || hadWildcard) await requireWildcardRoleAuthority(client, actorId);
        await client.query(`DELETE FROM role_capabilities WHERE role_id = $1`, [roleId]);
        // "inherit" matches the implicit default: no row needed.
        const explicitCapabilities = req.body.capabilities.filter((c) => c.state !== "inherit");
        await client.query(
          `INSERT INTO role_capabilities (role_id, capability, state)
           SELECT $1::int, capability, state::public.permission_state FROM unnest($2::text[], $3::text[]) AS t(capability, state)`,
          [
            roleId,
            explicitCapabilities.map((c) => c.capability),
            explicitCapabilities.map((c) => c.state),
          ],
        );
        await audit(client, {
          actorId,
          entityType: "role",
          entityId: roleId,
          action: "set_capabilities",
          source: "admin",
          before: { capabilities: before.capabilities },
          after: { capabilities: req.body.capabilities },
        });
        if (hadWildcard && !introducesWildcard) await assertActiveWildcardHolder(client);
        return loadRole(client, roleId);
      });
      await announceRoleChange(roleId);
      return result;
    },
  );

  api.delete(
    "/api/roles/:roleId",
    {
      preHandler: manage,
      config: manageCatalogueAccess,
      schema: {
        summary: "Soft-delete a role",
        description:
          "Soft-deletes a role (H8): sets deleted_at instead of removing the row, so its history, capability set, and member list survive for POST .../restore. A deleted role stops granting access immediately. Every default role (Platform administrator included) is deletable this way — the only role this route always refuses is system:superadmin, which is CLI-only.",
        params: roleIdParams,
        response: { 200: z.object({ deleted: z.literal(true) }) },
      },
    },
    async (req) => {
      const { roleId } = req.params;
      const ticketChanges = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const before = await loadRole(client, roleId);
        assertNotProtectedRole(before);
        if (before.deletedAt) throw new ConflictError("Role is already deleted", { roleId });
        const actorId = req.userId as number;
        await requireRoleMutationAuthority(client, actorId, before.position);
        const removesWildcard = await roleGrantsWildcard(client, roleId);
        await client.query(`UPDATE roles SET deleted_at = now() WHERE id = $1`, [roleId]);
        const changes = await reconcileRoleMembers(client, roleId);
        if (removesWildcard) await assertActiveWildcardHolder(client);
        await audit(client, {
          actorId,
          entityType: "role",
          entityId: roleId,
          action: "soft_delete",
          source: "admin",
          before,
        });
        return changes;
      });
      await publishTicketChanges(ticketChanges);
      await announceRoleChange(roleId);
      return { deleted: true as const };
    },
  );

  api.post(
    "/api/roles/:roleId/restore",
    {
      preHandler: manage,
      config: manageCatalogueAccess,
      schema: {
        summary: "Restore a soft-deleted role",
        description:
          "Clears deleted_at on a soft-deleted role (H8), reinstating its capability grants and member list immediately. The role keeps its original position; if another role has since taken that exact slot, this 409s instead of silently picking a new one — move the colliding role, or the one being restored, via PATCH .../position first, then retry.",
        params: roleIdParams,
        response: { 200: roleResponse },
      },
    },
    async (req) => {
      const { roleId } = req.params;
      const result = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const actorId = req.userId as number;
        const before = await loadRole(client, roleId);
        assertNotProtectedRole(before);
        if (!before.deletedAt) throw new ConflictError("Role is not deleted", { roleId });
        await requireRoleMutationAuthority(client, actorId, before.position);
        const { rows: collision } = await client.query(
          `SELECT id FROM roles WHERE position = $1 AND id <> $2 AND deleted_at IS NULL`,
          [before.position, roleId],
        );
        if (collision.length > 0) {
          throw new ConflictError(
            "Another role has since taken this role's position; move one of them before restoring",
            { position: before.position },
          );
        }
        await client.query(`UPDATE roles SET deleted_at = NULL WHERE id = $1`, [roleId]);
        const ticketChanges = await reconcileRoleMembers(client, roleId);
        await audit(client, {
          actorId,
          entityType: "role",
          entityId: roleId,
          action: "restore",
          source: "admin",
          after: { roleId },
        });
        return { role: await loadRole(client, roleId), ticketChanges };
      });
      await publishTicketChanges(result.ticketChanges);
      await announceRoleChange(roleId, result.ticketChanges.userIds);
      return result.role;
    },
  );

  api.get(
    "/api/roles/:roleId/seed-diff",
    {
      preHandler: manage,
      config: manageAccess,
      schema: {
        summary: "Compare a seeded role against its seed-time snapshot",
        description:
          "Reports whether this role is one of the seeded defaults (is_seeded=true) and, if so, whether its live role_capabilities have drifted from the ALLOW set it was seeded with (`role_seed_defaults`). `diff` lists every capability whose current tri-state differs from its seed-time state (missing on either side reads as 'inherit'); empty/isSeeded=false for a non-seeded or custom role, since neither carries a snapshot to compare against.",
        params: roleIdParams,
        response: { 200: seedDiffResponse },
      },
    },
    async (req) => {
      const { roleId } = req.params;
      const role = await loadRole(pool, roleId);
      if (!role.isSeeded) {
        return { isSeeded: false, hasDrifted: false, diff: [], eventAccess: null };
      }
      const { rows } = await pool.query(
        `SELECT capabilities, event_access FROM role_seed_defaults WHERE role_id = $1`,
        [roleId],
      );
      if (rows.length === 0)
        return { isSeeded: true, hasDrifted: false, diff: [], eventAccess: null };
      const defaults = rows[0].capabilities as Record<string, "allow" | "deny" | "inherit">;
      const current = new Map(role.capabilities.map((c) => [c.capability, c.state]));
      const defaultMap = new Map(Object.entries(defaults));
      const caps = new Set([...current.keys(), ...defaultMap.keys()]);
      const diff = [...caps]
        .map((capability) => ({
          capability,
          current: current.get(capability) ?? ("inherit" as const),
          default: defaultMap.get(capability) ?? ("inherit" as const),
        }))
        .filter((entry) => entry.current !== entry.default)
        .sort((a, b) => a.capability.localeCompare(b.capability));
      const defaultEventAccess = Boolean(rows[0].event_access);
      const eventAccess = {
        current: role.eventAccess,
        default: defaultEventAccess,
      };
      return {
        isSeeded: true,
        hasDrifted: diff.length > 0 || role.eventAccess !== defaultEventAccess,
        diff,
        eventAccess,
      };
    },
  );

  api.post(
    "/api/roles/:roleId/reset-to-default",
    {
      preHandler: manageWithIdempotency,
      config: manageCatalogueAccess,
      schema: {
        summary: "Reset a seeded role's capabilities to its seed-time snapshot",
        description:
          "Replaces this role's live role_capabilities with exactly its role_seed_defaults snapshot (H8) — the ALLOW set it was seeded with; nothing outside that set survives, everything else reverts to implicit INHERIT. Only valid for is_seeded=true roles that still carry a snapshot; system:superadmin is never seeded so this always 404s/403s for it. Guarded the same as PUT .../capabilities: the actor's highest role must sit above this role's position, and — since a reset can re-grant capabilities the role had drifted away from — the actor must already possess every capability that would newly become ALLOW as a result of the reset (or hold the wildcard). That means an admin who lost a capability since this role's last edit cannot use reset to hand it back to themselves via this role; they would need someone who still holds it to do so, or to edit the role's capabilities directly for whichever subset they do possess.",
        params: roleIdParams,
        response: { 200: roleResponse },
      },
    },
    async (req) => {
      const { roleId } = req.params;
      const result = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const actorId = req.userId as number;
        const before = await loadRole(client, roleId);
        assertNotProtectedRole(before);
        if (!before.isSeeded) {
          throw new BadRequestError("Only a seeded default role can be reset to default", {
            roleId,
          });
        }
        if (before.deletedAt) {
          throw new ConflictError("Restore this role before resetting its capabilities", {
            roleId,
          });
        }
        const { rows: snapshotRows } = await client.query(
          `SELECT capabilities, event_access FROM role_seed_defaults WHERE role_id = $1`,
          [roleId],
        );
        if (snapshotRows.length === 0) {
          throw new NotFoundError("This role has no seed snapshot to reset to", { roleId });
        }
        const defaults = snapshotRows[0].capabilities as Record<string, "allow">;
        const defaultEventAccess = Boolean(snapshotRows[0].event_access);
        await requireRoleMutationAuthority(client, actorId, before.position);
        // H8: possession guard applies only to capabilities the reset would
        // newly grant — one already ALLOW on the live role isn't "new".
        const currentAllow = new Set(
          before.capabilities.filter((c) => c.state === "allow").map((c) => c.capability),
        );
        const newlyAllow = Object.keys(defaults).filter((cap) => !currentAllow.has(cap));
        await requireCapabilityPossessionForStateChange(
          client,
          actorId,
          newlyAllow.map((capability) => ({ capability, state: "allow" as const })),
        );
        const introducesWildcard = Object.hasOwn(defaults, CAPABILITIES.ADMIN_ALL);
        const hadWildcard = await roleGrantsWildcard(client, roleId);
        if (introducesWildcard || hadWildcard) await requireWildcardRoleAuthority(client, actorId);
        await client.query(`DELETE FROM role_capabilities WHERE role_id = $1`, [roleId]);
        const afterCapabilities = Object.entries(defaults).map(([capability, state]) => ({
          capability,
          state,
        }));
        await client.query(
          `INSERT INTO role_capabilities (role_id, capability, state)
           SELECT $1::int, capability, state::public.permission_state FROM unnest($2::text[], $3::text[]) AS t(capability, state)`,
          [
            roleId,
            afterCapabilities.map((c) => c.capability),
            afterCapabilities.map((c) => c.state),
          ],
        );
        await client.query(`UPDATE roles SET event_access = $2 WHERE id = $1`, [
          roleId,
          defaultEventAccess,
        ]);
        const ticketChanges =
          defaultEventAccess === before.eventAccess
            ? NO_TICKET_CHANGES
            : await reconcileRoleMembers(client, roleId);
        await audit(client, {
          actorId,
          entityType: "role",
          entityId: roleId,
          action: "reset_to_default",
          source: "admin",
          before: { capabilities: before.capabilities, eventAccess: before.eventAccess },
          after: { capabilities: afterCapabilities, eventAccess: defaultEventAccess },
        });
        if (hadWildcard && !introducesWildcard) await assertActiveWildcardHolder(client);
        return { role: await loadRole(client, roleId), ticketChanges };
      });
      await publishTicketChanges(result.ticketChanges);
      await announceRoleChange(roleId, result.ticketChanges.userIds);
      return result.role;
    },
  );

  api.post(
    "/api/roles/:roleId/users/:userId",
    {
      preHandler: manageWithIdempotency,
      config: manageAccess,
      schema: {
        description:
          "Assigns an active role to the user in the viewed edition, enforcing role-authority rules. Audited in the same transaction (H8/H53).",
        summary: "Assign a role to a user",
        params: roleUserParams,
        response: { 200: roleResponse },
      },
    },
    async (req) => {
      const { roleId, userId } = req.params;
      const result = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const actorId = req.userId as number;
        const role = await loadRole(client, roleId);
        if (role.deletedAt) throw new NotFoundError("Role not found", { roleId });
        assertNotProtectedRole(role);
        await requireRoleMutationAuthority(client, actorId, role.position);
        // H8
        await requireCapabilityPossessionForAssignment(client, actorId, roleId);
        const { rows: userRows } = await client.query(
          `SELECT id FROM users
            WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
            FOR UPDATE`,
          [userId],
        );
        if (userRows.length === 0) throw new NotFoundError("User not found", { userId });
        await client.query(
          `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3)
           ON CONFLICT (user_id, role_id, event_key) DO NOTHING`,
          [userId, roleId, actorId],
        );
        // H8
        await applyRoleAssignmentGrantRules(client, userId, roleId, actorId);
        const ticketAccess = await reconcileTicketAccess(client, userId);
        await audit(client, {
          actorId,
          entityType: "role",
          entityId: roleId,
          action: "assign_user",
          source: "admin",
          after: { userId },
        });
        return {
          role: await loadRole(client, roleId),
          ticketChanges: {
            userIds: [userId],
            voidedPassIds: ticketAccess.voidedPassIds,
          },
        };
      });
      await publishTicketChanges(result.ticketChanges);
      await announceRoleChange(roleId, result.ticketChanges.userIds);
      return result.role;
    },
  );

  api.post(
    "/api/roles/:roleId/members-from-role",
    {
      preHandler: manageWithIdempotency,
      config: manageCatalogueAccess,
      schema: {
        description:
          "Assigns the role to every current member of sourceRoleId in the current edition, under the same authority rules as assigning it to one person (H8). Whoever gets sourceRoleId later is not affected. People who already have the role are left as they are. Audited per person in the same transaction (H53).",
        summary: "Assign a role to everyone who has another role",
        params: roleIdParams,
        body: z.object({ sourceRoleId: z.number().int() }),
        response: { 200: z.object({ role: roleResponse, added: z.number().int() }) },
      },
    },
    async (req) => {
      const { roleId } = req.params;
      const { sourceRoleId } = req.body;
      const result = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const actorId = req.userId as number;
        const role = await loadRole(client, roleId);
        if (role.deletedAt) throw new NotFoundError("Role not found", { roleId });
        assertNotProtectedRole(role);
        await requireRoleMutationAuthority(client, actorId, role.position);
        await requireCapabilityPossessionForAssignment(client, actorId, roleId);
        const source = await loadRole(client, sourceRoleId);
        if (source.deletedAt) throw new NotFoundError("Source role not found", { sourceRoleId });
        if (sourceRoleId === roleId)
          throw new BadRequestError("A role cannot take its members from itself", { roleId });
        const { rows } = await client.query<{ user_id: number }>(
          `INSERT INTO user_roles (user_id, role_id, assigned_by)
           SELECT id, $2::int, $3::int FROM users
            WHERE id = ANY($1::int[]) AND NOT EXISTS (
              SELECT 1 FROM user_roles held
               WHERE held.user_id = users.id AND held.role_id = $2
                 AND (held.event_key IS NULL OR held.event_key = current_edition())
            )
           ON CONFLICT DO NOTHING
           RETURNING user_id`,
          [source.memberIds, roleId, actorId],
        );
        const userIds = rows.map((row) => row.user_id).sort((a, b) => a - b);
        await applyRoleAssignmentGrantRulesMany(client, userIds, roleId, actorId);
        const voidedPassIds = await reconcileTicketAccessMany(client, userIds);
        await auditMany(
          client,
          userIds.map((userId) => ({
            actorId,
            entityType: "role",
            entityId: roleId,
            action: "assign_user",
            source: "admin",
            after: { userId, sourceRoleId },
          })),
        );
        return {
          role: await loadRole(client, roleId),
          ticketChanges: { userIds, voidedPassIds },
        };
      });
      await publishTicketChanges(result.ticketChanges);
      await announceRoleChange(roleId, result.ticketChanges.userIds);
      return { role: result.role, added: result.ticketChanges.userIds.length };
    },
  );

  api.delete(
    "/api/roles/:roleId/users/:userId",
    {
      preHandler: manageWithIdempotency,
      config: manageAccess,
      schema: {
        description:
          "Removes the role from the user in the viewed edition only, enforcing role-authority rules. Automatic grants do not give it back; assigning it by hand does. An already absent assignment has no side effects. Changes are audited in the same transaction (H8/H53).",
        summary: "Remove a role from a user",
        params: roleUserParams,
        response: { 200: roleResponse },
      },
    },
    async (req) => {
      const { roleId, userId } = req.params;
      const result = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const actorId = req.userId as number;
        const role = await loadRole(client, roleId);
        assertNotProtectedRole(role);
        await requireRoleMutationAuthority(client, actorId, role.position);
        const removesWildcard = await roleGrantsWildcard(client, roleId);
        const { rows: userRows } = await client.query(
          `SELECT id FROM users
            WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
            FOR UPDATE`,
          [userId],
        );
        if (userRows.length === 0) throw new NotFoundError("User not found", { userId });
        const { rowCount } = await client.query(
          `DELETE FROM user_roles
            WHERE user_id = $1 AND role_id = $2 AND event_key = current_edition()`,
          [userId, roleId],
        );
        if (!rowCount) return { role, ticketChanges: null };
        await client.query(
          `INSERT INTO user_role_removals (user_id, role_id, removed_by) VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING`,
          [userId, roleId, actorId],
        );
        // H8
        await applyRoleAssignmentRevokeRules(client, userId, roleId, actorId);
        const ticketAccess = await reconcileTicketAccess(client, userId);
        if (removesWildcard) await assertActiveWildcardHolder(client, undefined);
        await audit(client, {
          actorId,
          entityType: "role",
          entityId: roleId,
          action: "remove_user",
          source: "admin",
          before: { userId },
        });
        return {
          role: await loadRole(client, roleId),
          ticketChanges: {
            userIds: [userId],
            voidedPassIds: ticketAccess.voidedPassIds,
          },
        };
      });
      if (result.ticketChanges) {
        await publishTicketChanges(result.ticketChanges);
        await announceRoleChange(roleId, result.ticketChanges.userIds);
      }
      return result.role;
    },
  );

  api.get(
    "/api/users/:userId/roles",
    {
      preHandler: readRoles,
      config: routeAccess({
        kind: "capability",
        anyOf: [CAPABILITIES.PERMISSIONS_MANAGE, CAPABILITIES.INVITES_MANAGE],
      }),
      schema: {
        description:
          "The user's complete assigned-role set in the viewed edition (plus global roles), for PERMISSIONS_MANAGE or INVITES_MANAGE holders (H8).",
        summary: "List a user's assigned roles",
        params: z.object({ userId: z.coerce.number().int() }),
        response: {
          200: z.array(
            z.object({
              id: z.number(),
              name: z.string(),
              position: z.number(),
              isVisible: z.boolean(),
              eventAccess: z.boolean(),
            }),
          ),
        },
      },
    },
    async (req) => {
      const { rows } = await pool.query(
        `SELECT r.id, r.name, r.position, r.is_visible, r.event_access
           FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
          WHERE ur.user_id = $1 AND r.deleted_at IS NULL
            AND (ur.event_key IS NULL OR ur.event_key = current_edition())
          ORDER BY r.position DESC`,
        [req.params.userId],
      );
      return rows.map((r: Record<string, unknown>) => ({
        id: r.id as number,
        name: r.name as string,
        position: r.position as number,
        isVisible: r.is_visible as boolean,
        eventAccess: r.event_access as boolean,
      }));
    },
  );

  api.get(
    "/api/roles/capability-catalogue",
    {
      preHandler: manage,
      config: manageAccess,
      schema: {
        summary: "List every known capability",
        description: "The full shared capability catalog (H8), for the role capability editor.",
        response: { 200: z.array(z.string()) },
      },
    },
    async () => [...ALL_CAPABILITIES],
  );
}
