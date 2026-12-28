import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { TRIGGER_EVENTS } from "@hackos/shared/role-grant-triggers";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  assignRole,
  asUser,
  authorizationContextFor,
  createRole,
  createUser,
  createUserWithCapabilities,
  expectIdempotentReplay,
  seedRoleDefaults,
  useTestApp,
} from "../helpers.js";
import { databaseUrl, dropDatabase, ensureDatabase } from "../test-database.js";

const getApp = useTestApp();

async function manager(): Promise<number> {
  return createUserWithCapabilities([CAPABILITIES.PERMISSIONS_MANAGE]);
}

async function raiseToTop(userId: number): Promise<void> {
  const { pool } = await import("../../src/db/pool.js");
  await pool.query(
    `UPDATE roles SET position = 1000000 WHERE id IN (SELECT role_id FROM user_roles WHERE user_id = $1)`,
    [userId],
  );
}

async function highPositionManager(extraCapabilities: string[] = []): Promise<number> {
  const actor = await createUserWithCapabilities([
    CAPABILITIES.PERMISSIONS_MANAGE,
    ...extraCapabilities,
  ]);
  await raiseToTop(actor);
  return actor;
}

async function createRoleAt(
  position: number,
  name: string,
  capabilities: string[] = [],
): Promise<number> {
  const roleId = await createRole(capabilities, { name });
  const { pool } = await import("../../src/db/pool.js");
  await pool.query(`UPDATE roles SET position = $1 WHERE id = $2`, [position, roleId]);
  return roleId;
}

async function setCapability(
  actor: number,
  roleId: number,
  capability: string,
  state: "allow" | "deny" | "inherit",
) {
  const a = await getApp();
  return a.inject({
    method: "PUT",
    url: `/api/roles/${roleId}/capabilities`,
    headers: asUser(actor),
    payload: { capabilities: [{ capability, state }] },
  });
}

/**
 * Self-management is blocked at one's own ceiling, so the last-holder invariant is only
 * reachable from above.
 */
async function soleWildcardHolderBelowTopActor() {
  const wildcardHolder = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
  const { pool } = await import("../../src/db/pool.js");
  const { rows } = await pool.query(
    `SELECT role_id, position FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
    [wildcardHolder],
  );
  const roleId = rows[0].role_id as number;
  const rolePosition = rows[0].position as number;
  const topActor = await manager();
  await pool.query(
    `UPDATE roles SET position = $2 WHERE id = (SELECT role_id FROM user_roles WHERE user_id = $1)`,
    [topActor, rolePosition + 1000],
  );
  return { wildcardHolder, roleId, topActor };
}

describe("role catalog query scaling", () => {
  it("loads capabilities and members once for multiple roles", async () => {
    const a = await getApp();
    const actor = await manager();
    const member = await createUser();
    const first = await createRole([CAPABILITIES.USERS_READ]);
    const second = await createRole([CAPABILITIES.PROJECTS_READ]);
    await assignRole(member, first);
    await assignRole(member, second);
    const { pool } = await import("../../src/db/pool.js");
    const querySpy = vi.spyOn(pool, "query");
    try {
      const response = await a.inject({ method: "GET", url: "/api/roles", headers: asUser(actor) });
      expect(response.statusCode).toBe(200);
      const roles = response.json();
      expect(roles.find((role: { id: number }) => role.id === first)).toMatchObject({
        memberIds: [member],
        capabilities: expect.arrayContaining([
          expect.objectContaining({ capability: CAPABILITIES.USERS_READ }),
        ]),
      });
      expect(roles.find((role: { id: number }) => role.id === second)).toMatchObject({
        memberIds: [member],
      });
      expect(
        querySpy.mock.calls.filter(
          ([sql]) =>
            String(sql).includes("FROM role_capabilities") &&
            String(sql).includes("ANY($1::int[])"),
        ),
      ).toHaveLength(1);
    } finally {
      querySpy.mockRestore();
    }
  });
});

describe("H8 role resolution semantics", () => {
  it("ALLOW on the highest-position role overrides DENY below it", async () => {
    const { userHasCapability } = await import("../../src/lib/capabilities.js");
    const userId = await createUser();
    const denyRole = await createRole([]);
    const allowRole = await createRole([]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE roles SET position = 200 WHERE id = $1`, [allowRole]);
    await pool.query(`UPDATE roles SET position = 100 WHERE id = $1`, [denyRole]);
    await pool.query(
      `INSERT INTO role_capabilities (role_id, capability, state) VALUES ($1, $2, 'deny')`,
      [denyRole, CAPABILITIES.USERS_READ],
    );
    await pool.query(
      `INSERT INTO role_capabilities (role_id, capability, state) VALUES ($1, $2, 'allow')`,
      [allowRole, CAPABILITIES.USERS_READ],
    );
    await assignRole(userId, denyRole);
    await assignRole(userId, allowRole);

    expect(
      await userHasCapability(await authorizationContextFor(userId), CAPABILITIES.USERS_READ),
    ).toBe(true);
  });

  it("DENY short-circuits regardless of a lower ALLOW", async () => {
    const { userHasCapability } = await import("../../src/lib/capabilities.js");
    const { pool } = await import("../../src/db/pool.js");
    const userId = await createUser();
    const higher = await createRole([]);
    const lower = await createRole([CAPABILITIES.USERS_READ]);
    await pool.query(`UPDATE roles SET position = 500 WHERE id = $1`, [higher]);
    await pool.query(`UPDATE roles SET position = 100 WHERE id = $1`, [lower]);
    await pool.query(
      `INSERT INTO role_capabilities (role_id, capability, state) VALUES ($1, $2, 'deny')`,
      [higher, CAPABILITIES.USERS_READ],
    );
    await assignRole(userId, higher);
    await assignRole(userId, lower);
    expect(
      await userHasCapability(await authorizationContextFor(userId), CAPABILITIES.USERS_READ),
    ).toBe(false);
  });

  it("INHERIT skips to the next-lower-position role the user ALSO holds, not the global next role", async () => {
    const { userHasCapability } = await import("../../src/lib/capabilities.js");
    const { pool } = await import("../../src/db/pool.js");
    const userId = await createUser();
    const top = await createRole([]);
    const globalMiddleNotHeld = await createRole([]);
    const bottom = await createRole([CAPABILITIES.USERS_READ]);
    await pool.query(`UPDATE roles SET position = 300 WHERE id = $1`, [top]);
    await pool.query(`UPDATE roles SET position = 200 WHERE id = $1`, [globalMiddleNotHeld]);
    await pool.query(`UPDATE roles SET position = 100 WHERE id = $1`, [bottom]);
    await pool.query(
      `INSERT INTO role_capabilities (role_id, capability, state) VALUES ($1, $2, 'deny')`,
      [globalMiddleNotHeld, CAPABILITIES.USERS_READ],
    );
    await assignRole(userId, top);
    await assignRole(userId, bottom);
    expect(
      await userHasCapability(await authorizationContextFor(userId), CAPABILITIES.USERS_READ),
    ).toBe(true);
  });

  it("an all-INHERIT chain denies", async () => {
    const { userHasCapability } = await import("../../src/lib/capabilities.js");
    const userId = await createUser();
    const roleA = await createRole([]);
    const roleB = await createRole([]);
    await assignRole(userId, roleA);
    await assignRole(userId, roleB);
    expect(
      await userHasCapability(await authorizationContextFor(userId), CAPABILITIES.USERS_READ),
    ).toBe(false);
  });

  it("a user with no roles is denied everything", async () => {
    const { userHasCapability } = await import("../../src/lib/capabilities.js");
    const userId = await createUser();
    const context = await authorizationContextFor(userId);
    expect(await userHasCapability(context, CAPABILITIES.USERS_READ)).toBe(false);
    expect(await userHasCapability(context, CAPABILITIES.ADMIN_ALL)).toBe(false);
  });

  it("'*' still grants every capability", async () => {
    const { userHasCapability } = await import("../../src/lib/capabilities.js");
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const context = await authorizationContextFor(admin);
    expect(await userHasCapability(context, CAPABILITIES.QUEUE_ADMIN)).toBe(true);
    expect(await userHasCapability(context, CAPABILITIES.AUDIT_READ)).toBe(true);
  });

  it("a user holding a non-visible role alongside a visible one resolves to the visible role everywhere (mirrors Event Director + Organizer): getEffectiveRole, getHighestVisibleRoleName, and the bulk user_effective_role_name view all agree", async () => {
    const { getEffectiveRole, getHighestVisibleRoleName } = await import(
      "../../src/modules/access/role.js"
    );
    const { pool } = await import("../../src/db/pool.js");
    const userId = await createUser();
    // Higher position, NOT visible — mirrors the real "Event Director"
    // (is_visible=false) sitting above the real "Organizer"
    // (is_visible=true, higher position wins the ALLOW/DENY chain but not
    // here — this is about the *displayed* role, not capabilities).
    const hiddenTop = await createRole([], { name: "hidden-top", isVisible: false });
    const visibleBelow = await createRole([], { name: "visible-below", isVisible: true });
    await pool.query(`UPDATE roles SET position = 18700 WHERE id = $1`, [hiddenTop]);
    await pool.query(`UPDATE roles SET position = 5000 WHERE id = $1`, [visibleBelow]);
    await assignRole(userId, hiddenTop);
    await assignRole(userId, visibleBelow);

    expect((await getEffectiveRole(pool, userId))?.name).toBe("visible-below");
    expect(await getHighestVisibleRoleName(pool, userId)).toBe("visible-below");
    const { rows } = await pool.query(
      `SELECT role_name FROM user_effective_role_name WHERE user_id = $1`,
      [userId],
    );
    expect(rows[0]?.role_name).toBe("visible-below");
  });
});

describe("H8 admin-hierarchy mutation authority", () => {
  it("an actor can manage only strictly-lower-position roles", async () => {
    const a = await getApp();
    const midManager = await createUserWithCapabilities([CAPABILITIES.PERMISSIONS_MANAGE]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE roles SET position = 500 WHERE id = (
      SELECT role_id FROM user_roles WHERE user_id = $1
    )`,
      [midManager],
    );

    const lower = await a.inject({
      method: "POST",
      url: "/api/roles",
      headers: asUser(midManager),
      payload: { name: "lower-role", position: 100 },
    });
    expect(lower.statusCode).toBe(201);

    const equal = await a.inject({
      method: "POST",
      url: "/api/roles",
      headers: asUser(midManager),
      payload: { name: "equal-role", position: 500 },
    });
    expect(equal.statusCode).toBe(403);

    const higher = await a.inject({
      method: "POST",
      url: "/api/roles",
      headers: asUser(midManager),
      payload: { name: "higher-role", position: 900 },
    });
    expect(higher.statusCode).toBe(403);
  });

  it("cannot reorder a role so its new position ends up at or above the actor's highest", async () => {
    const a = await getApp();
    const actor = await createUserWithCapabilities([CAPABILITIES.PERMISSIONS_MANAGE]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE roles SET position = 500 WHERE id = (SELECT role_id FROM user_roles WHERE user_id = $1)`,
      [actor],
    );
    const targetRole = await createRole([], { name: "reorder-target" });
    await pool.query(`UPDATE roles SET position = 100 WHERE id = $1`, [targetRole]);

    const selfElevate = await a.inject({
      method: "PATCH",
      url: `/api/roles/${targetRole}/position`,
      headers: asUser(actor),
      payload: { position: 500 },
    });
    expect(selfElevate.statusCode).toBe(403);

    const escalate = await a.inject({
      method: "PATCH",
      url: `/api/roles/${targetRole}/position`,
      headers: asUser(actor),
      payload: { position: 800 },
    });
    expect(escalate.statusCode).toBe(403);

    const fine = await a.inject({
      method: "PATCH",
      url: `/api/roles/${targetRole}/position`,
      headers: asUser(actor),
      payload: { position: 200 },
    });
    expect(fine.statusCode).toBe(200);
    expect(fine.json().position).toBe(200);
  });

  it("blocks self-role-elevation: assigning a role at/above the actor's own highest", async () => {
    const a = await getApp();
    const actor = await createUserWithCapabilities([CAPABILITIES.PERMISSIONS_MANAGE]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE roles SET position = 500 WHERE id = (SELECT role_id FROM user_roles WHERE user_id = $1)`,
      [actor],
    );
    const higherRole = await createRole([], { name: "self-elevate-target" });
    await pool.query(`UPDATE roles SET position = 600 WHERE id = $1`, [higherRole]);

    const res = await a.inject({
      method: "POST",
      url: `/api/roles/${higherRole}/users/${actor}`,
      headers: asUser(actor),
    });
    expect(res.statusCode).toBe(403);
  });

  it("requires PERMISSIONS_MANAGE on mutating routes", async () => {
    const a = await getApp();
    const pleb = await createUser();
    const res = await a.inject({
      method: "POST",
      url: "/api/roles",
      headers: asUser(pleb),
      payload: { name: "nope", position: 1 },
    });
    expect(res.statusCode).toBe(403);
  });

  it("keeps at least one active wildcard holder", async () => {
    const a = await getApp();
    const { wildcardHolder, roleId, topActor } = await soleWildcardHolderBelowTopActor();

    const removal = await a.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}/users/${wildcardHolder}`,
      headers: asUser(topActor),
    });
    expect(removal.statusCode).toBe(409);
  });
});

describe("H8 canonical event-access projection", () => {
  it("uses OR semantics across assigned non-deleted roles, independent of visibility", async () => {
    const { hasEventAccess } = await import("../../src/modules/access/role.js");
    const { pool } = await import("../../src/db/pool.js");
    const userId = await createUser();
    const first = await createRole([], { eventAccess: true, isVisible: false });
    const second = await createRole([], { eventAccess: true, isVisible: true });

    expect(await hasEventAccess(pool, userId)).toBe(false);
    await assignRole(userId, first);
    expect(await hasEventAccess(pool, userId)).toBe(true);
    await assignRole(userId, second);

    await pool.query(`UPDATE roles SET deleted_at = now() WHERE id = $1`, [first]);
    expect(await hasEventAccess(pool, userId)).toBe(true);
    await pool.query(`UPDATE roles SET deleted_at = now() WHERE id = $1`, [second]);
    expect(await hasEventAccess(pool, userId)).toBe(false);
  });

  it("requires an active account and ignores non-event roles", async () => {
    const { hasEventAccess } = await import("../../src/modules/access/role.js");
    const { pool } = await import("../../src/db/pool.js");
    const userId = await createUser();
    const roleId = await createRole([], { eventAccess: false });

    await assignRole(userId, roleId);
    expect(await hasEventAccess(pool, userId)).toBe(false);

    const eventRoleId = await createRole([], { eventAccess: true });
    await assignRole(userId, eventRoleId);
    expect(await hasEventAccess(pool, userId)).toBe(true);

    await pool.query(`UPDATE users SET account_state = 'removal_pending' WHERE id = $1`, [userId]);
    expect(await hasEventAccess(pool, userId)).toBe(false);
  });
});

describe("H8 roles CRUD and assignment API", () => {
  it("replays role create, edit, reorder, capability, reset, assign and remove mutations once", async () => {
    const app = await getApp();
    const actor = await createUserWithCapabilities([
      CAPABILITIES.PERMISSIONS_MANAGE,
      CAPABILITIES.USERS_READ,
    ]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE roles SET position = 2000000000 WHERE id IN (SELECT role_id FROM user_roles WHERE user_id = $1)`,
      [actor],
    );

    const created = await expectIdempotentReplay(
      app,
      actor,
      {
        method: "POST",
        url: "/api/roles",
        key: "role-create",
        payload: {
          name: "idempotent-role",
          position: 100,
          isVisible: true,
          eventAccess: false,
        },
      },
      201,
      { entityType: "role", entityId: (body) => Number(body.id), action: "create" },
    );
    const roleId = created.json().id as number;
    await pool.query(`UPDATE roles SET is_seeded = true WHERE id = $1`, [roleId]);
    await seedRoleDefaults(roleId, { [CAPABILITIES.USERS_READ]: "allow" }, false);

    await expectIdempotentReplay(
      app,
      actor,
      {
        method: "PATCH",
        url: `/api/roles/${roleId}`,
        key: "role-edit",
        payload: { name: "idempotent-role-renamed", isVisible: false },
      },
      200,
      { entityType: "role", entityId: roleId, action: "update" },
    );

    await expectIdempotentReplay(
      app,
      actor,
      {
        method: "PATCH",
        url: `/api/roles/${roleId}/position`,
        key: "role-reorder",
        payload: { position: 200 },
      },
      200,
      { entityType: "role", entityId: roleId, action: "reorder" },
    );

    await expectIdempotentReplay(
      app,
      actor,
      {
        method: "PUT",
        url: `/api/roles/${roleId}/capabilities`,
        key: "role-capabilities",
        payload: { capabilities: [{ capability: CAPABILITIES.USERS_READ, state: "deny" }] },
      },
      200,
      { entityType: "role", entityId: roleId, action: "set_capabilities" },
    );

    await expectIdempotentReplay(
      app,
      actor,
      {
        method: "POST",
        url: `/api/roles/${roleId}/reset-to-default`,
        key: "role-reset",
      },
      200,
      { entityType: "role", entityId: roleId, action: "reset_to_default" },
    );

    const memberId = await createUser();
    await expectIdempotentReplay(
      app,
      actor,
      {
        method: "POST",
        url: `/api/roles/${roleId}/users/${memberId}`,
        key: "role-assign",
      },
      200,
      { entityType: "role", entityId: roleId, action: "assign_user" },
    );

    await expectIdempotentReplay(
      app,
      actor,
      {
        method: "DELETE",
        url: `/api/roles/${roleId}/users/${memberId}`,
        key: "role-remove",
      },
      200,
      { entityType: "role", entityId: roleId, action: "remove_user" },
    );

    const { rows } = await pool.query<{ action: string }>(
      `SELECT action FROM audit_log WHERE entity_type = 'role' AND entity_id = $1 ORDER BY id`,
      [String(roleId)],
    );
    expect(rows.map((row) => row.action)).toEqual([
      "create",
      "update",
      "reorder",
      "set_capabilities",
      "reset_to_default",
      "assign_user",
      "remove_user",
    ]);
  });

  it("hides internal Store-review roles without hiding similarly named real roles (H8)", async () => {
    const app = await getApp();
    const actor = await manager();
    const { REVIEW_FIXTURE_ROLES } = await import(
      "../../src/modules/access/review-fixture-roles.js"
    );
    const hiddenIds = await Promise.all(
      Object.values(REVIEW_FIXTURE_ROLES).map((role) => createRole([], { name: role.name })),
    );
    const realRoleId = await createRole([], { name: "App review volunteers" });
    const { pool } = await import("../../src/db/pool.js");
    for (const includeDeleted of [false, true]) {
      if (includeDeleted)
        await pool.query(
          "UPDATE roles SET deleted_at = now(), is_seeded = true WHERE id = ANY($1::int[])",
          [hiddenIds],
        );
      const response = await app.inject({
        method: "GET",
        url: `/api/roles?includeDeleted=${includeDeleted}`,
        headers: asUser(actor),
      });
      expect(response.statusCode).toBe(200);
      const ids = response.json().map((role: { id: number }) => role.id);
      expect(ids).toContain(realRoleId);
      for (const id of hiddenIds) expect(ids).not.toContain(id);
    }
    expect(
      (await pool.query("SELECT id FROM roles WHERE id = ANY($1::int[])", [hiddenIds])).rowCount,
    ).toBe(hiddenIds.length);
  });

  it("does not expose synthetic Store-review accounts as role members", async () => {
    const a = await getApp();
    const actor = await manager();
    const roleId = await createRole([], { name: "fixture-hidden-members" });
    const realUser = await createUser();
    const fixtureUser = await createUser();
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [fixtureUser]);
    await pool.query(
      `INSERT INTO user_roles (user_id, role_id)
       VALUES ($1, $3), ($2, $3)`,
      [realUser, fixtureUser, roleId],
    );

    const response = await a.inject({
      method: "GET",
      url: "/api/roles",
      headers: asUser(actor),
    });
    expect(response.statusCode).toBe(200);
    const role = response.json().find((item: { id: number }) => item.id === roleId);
    expect(role.memberIds).toEqual([realUser]);
  });

  it("creates, edits capabilities, reorders, and deletes a role with audit rows", async () => {
    const a = await getApp();
    const actor = await createUserWithCapabilities([
      CAPABILITIES.PERMISSIONS_MANAGE,
      CAPABILITIES.ACCREDIT_SCAN,
    ]);
    const { pool } = await import("../../src/db/pool.js");
    // Give this manager a very high position so it can manage the roles it creates.
    await raiseToTop(actor);

    const created = await a.inject({
      method: "POST",
      url: "/api/roles",
      headers: asUser(actor),
      payload: { name: "scanners", position: 10, capabilities: [] },
    });
    expect(created.statusCode).toBe(201);
    const roleId = created.json().id as number;

    const capsSet = await a.inject({
      method: "PUT",
      url: `/api/roles/${roleId}/capabilities`,
      headers: asUser(actor),
      payload: { capabilities: [{ capability: CAPABILITIES.ACCREDIT_SCAN, state: "allow" }] },
    });
    expect(capsSet.statusCode).toBe(200);
    expect(capsSet.json().capabilities).toEqual([
      { capability: CAPABILITIES.ACCREDIT_SCAN, state: "allow" },
    ]);

    const reordered = await a.inject({
      method: "PATCH",
      url: `/api/roles/${roleId}/position`,
      headers: asUser(actor),
      payload: { position: 20 },
    });
    expect(reordered.statusCode).toBe(200);
    expect(reordered.json().position).toBe(20);

    const member = await createUser();
    const assigned = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/users/${member}`,
      headers: asUser(actor),
    });
    expect(assigned.statusCode).toBe(200);
    expect(assigned.json().memberIds).toContain(member);

    const { userHasCapability } = await import("../../src/lib/capabilities.js");
    expect(
      await userHasCapability(await authorizationContextFor(member), CAPABILITIES.ACCREDIT_SCAN),
    ).toBe(true);

    const removed = await a.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}/users/${member}`,
      headers: asUser(actor),
    });
    expect(removed.statusCode).toBe(200);
    expect(
      await userHasCapability(await authorizationContextFor(member), CAPABILITIES.ACCREDIT_SCAN),
    ).toBe(false);

    const deleted = await a.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}`,
      headers: asUser(actor),
    });
    expect(deleted.statusCode).toBe(200);

    const { rows } = await pool.query(
      `SELECT action FROM audit_log WHERE entity_type = 'role' AND entity_id = $1 ORDER BY id`,
      [String(roleId)],
    );
    expect(rows.map((r: { action: string }) => r.action)).toEqual([
      "create",
      "set_capabilities",
      "reorder",
      "assign_user",
      "remove_user",
      "soft_delete",
    ]);
  });

  it("a position collision on reorder 409s", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    await createRoleAt(10, "collide-a");
    const roleB = await createRoleAt(20, "collide-b");

    const res = await a.inject({
      method: "PATCH",
      url: `/api/roles/${roleB}/position`,
      headers: asUser(actor),
      payload: { position: 10 },
    });
    expect(res.statusCode).toBe(409);
  });

  it("serializes two concurrent reorders onto the same position: exactly one wins", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const roleA = await createRoleAt(10, "race-a");
    const roleB = await createRoleAt(20, "race-b");

    const [first, second] = await Promise.all([
      a.inject({
        method: "PATCH",
        url: `/api/roles/${roleA}/position`,
        headers: asUser(actor),
        payload: { position: 999 },
      }),
      a.inject({
        method: "PATCH",
        url: `/api/roles/${roleB}/position`,
        headers: asUser(actor),
        payload: { position: 999 },
      }),
    ]);
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 409]);
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM roles WHERE position = 999`);
    expect(rows[0].n).toBe(1);
  });
});

describe("H8 sponsor auto-grant rule and application-confirmation role grant", () => {
  it("grants and revokes the Sponsor role through role_grant_rules on enterprise link/unlink", async () => {
    const { pool, withTransaction } = await import("../../src/db/pool.js");
    const { applyRoleGrantRule } = await import("../../src/modules/access/role-grants.js");
    const sponsorRole = await createRole([], { name: "Sponsor" });
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, trigger_event, action) VALUES ($1, 'sponsor.enterprise_linked', 'grant')`,
      [sponsorRole],
    );
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, trigger_event, action) VALUES ($1, 'sponsor.enterprise_unlinked', 'revoke')`,
      [sponsorRole],
    );
    const userId = await createUser();

    await withTransaction((client) =>
      applyRoleGrantRule(client, userId, "sponsor.enterprise_linked", null),
    );
    const { rows: afterGrant } = await pool.query(
      `SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`,
      [userId, sponsorRole],
    );
    expect(afterGrant).toHaveLength(1);

    await withTransaction((client) =>
      applyRoleGrantRule(client, userId, "sponsor.enterprise_unlinked", null),
    );
    const { rows: afterRevoke } = await pool.query(
      `SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`,
      [userId, sponsorRole],
    );
    expect(afterRevoke).toHaveLength(0);
  });

  it("a global rule (enterprise_id NULL) fires for any enterprise passed as context", async () => {
    const { pool, withTransaction } = await import("../../src/db/pool.js");
    const { applyRoleGrantRule } = await import("../../src/modules/access/role-grants.js");
    const role = await createRole([], { name: "global-trigger-role" });
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, trigger_event, action) VALUES ($1, 'sponsor.enterprise_linked', 'grant')`,
      [role],
    );
    const { rows: entRows } = await pool.query(
      `INSERT INTO enterprises (name) VALUES ('GlobalCo') RETURNING id`,
    );
    const enterpriseId = entRows[0].id as number;
    const userId = await createUser();

    await withTransaction((client) =>
      applyRoleGrantRule(client, userId, "sponsor.enterprise_linked", null, { enterpriseId }),
    );
    const { rows } = await pool.query(
      `SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`,
      [userId, role],
    );
    expect(rows).toHaveLength(1);
  });

  it("an enterprise-scoped rule only fires for that specific enterprise", async () => {
    const { pool, withTransaction } = await import("../../src/db/pool.js");
    const { applyRoleGrantRule } = await import("../../src/modules/access/role-grants.js");
    const role = await createRole([], { name: "scoped-trigger-role" });
    const { rows: entRows } = await pool.query(
      `INSERT INTO enterprises (name) VALUES ('ScopedCo'), ('OtherCo') RETURNING id`,
    );
    const scopedEnterpriseId = entRows[0].id as number;
    const otherEnterpriseId = entRows[1].id as number;
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, trigger_event, action, enterprise_id)
       VALUES ($1, 'sponsor.enterprise_linked', 'grant', $2)`,
      [role, scopedEnterpriseId],
    );

    const scopedUser = await createUser();
    const otherUser = await createUser();
    await withTransaction((client) =>
      applyRoleGrantRule(client, scopedUser, "sponsor.enterprise_linked", null, {
        enterpriseId: scopedEnterpriseId,
      }),
    );
    await withTransaction((client) =>
      applyRoleGrantRule(client, otherUser, "sponsor.enterprise_linked", null, {
        enterpriseId: otherEnterpriseId,
      }),
    );

    const { rows: scopedGrant } = await pool.query(
      `SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`,
      [scopedUser, role],
    );
    expect(scopedGrant).toHaveLength(1);
    const { rows: otherGrant } = await pool.query(
      `SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`,
      [otherUser, role],
    );
    expect(otherGrant).toHaveLength(0);
  });

  it("a global and an enterprise-specific rule for the same trigger both apply", async () => {
    const { pool, withTransaction } = await import("../../src/db/pool.js");
    const { applyRoleGrantRule } = await import("../../src/modules/access/role-grants.js");
    const globalRole = await createRole([], { name: "coexist-global-role" });
    const scopedRole = await createRole([], { name: "coexist-scoped-role" });
    const { rows: entRows } = await pool.query(
      `INSERT INTO enterprises (name) VALUES ('CoexistCo') RETURNING id`,
    );
    const enterpriseId = entRows[0].id as number;
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, trigger_event, action) VALUES ($1, 'sponsor.enterprise_linked', 'grant')`,
      [globalRole],
    );
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, trigger_event, action, enterprise_id)
       VALUES ($1, 'sponsor.enterprise_linked', 'grant', $2)`,
      [scopedRole, enterpriseId],
    );
    const userId = await createUser();

    await withTransaction((client) =>
      applyRoleGrantRule(client, userId, "sponsor.enterprise_linked", null, { enterpriseId }),
    );
    const { rows } = await pool.query(
      `SELECT role_id FROM user_roles WHERE user_id = $1 ORDER BY role_id`,
      [userId],
    );
    expect(rows.map((r) => r.role_id).sort()).toEqual([globalRole, scopedRole].sort());
  });

  it("grants every one of a form's configured roles on confirmation, alongside ticket issuance", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const grantedRoleA = await createRole([], { name: "confirmed-applicant-role-a" });
    const grantedRoleB = await createRole([], { name: "confirmed-applicant-role-b" });

    const { rows: appRows } = await pool.query(
      `INSERT INTO applications
         (name, template, sections, confirmation_window_hours, current_form_version)
       VALUES ('Test form', '[]'::jsonb, '[]'::jsonb, 168, 1)
       RETURNING id`,
    );
    const applicationId = appRows[0].id as number;
    await pool.query(
      `INSERT INTO application_grants_roles (application_id, role_id) VALUES ($1, $2), ($1, $3)`,
      [applicationId, grantedRoleA, grantedRoleB],
    );
    const { ensureApplicationFormVersion } = await import("../helpers.js");
    const formVersionId = await ensureApplicationFormVersion(applicationId);
    const userId = await createUser({ email: "confirm-role-grant@test.local" });
    const { rows: tokenRows } = await pool.query(
      `INSERT INTO email_verification_tokens (token, type, email, user_id, expires_at)
       VALUES ($1, 'spot_confirmation', $2, $3, now() + interval '1 day')
       RETURNING id`,
      [`test-confirm-token-${userId}`, "confirm-role-grant@test.local", userId],
    );
    const { rows: respRows } = await pool.query(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, status, confirmation_token_id)
       VALUES ($1, $2, $3, 'accepted', $4) RETURNING id`,
      [userId, applicationId, formVersionId, tokenRows[0].id],
    );
    const responseId = respRows[0].id as number;

    const { confirmByResponseId } = await import("../../src/modules/applications/service.js");
    await confirmByResponseId(responseId, "admin_override", null);

    const { rows: roleRows } = await pool.query(
      `SELECT role_id FROM user_roles WHERE user_id = $1 ORDER BY role_id`,
      [userId],
    );
    expect(roleRows.map((r) => r.role_id).sort()).toEqual([grantedRoleA, grantedRoleB].sort());
    const { rows: ticketRows } = await pool.query(`SELECT 1 FROM tickets WHERE user_id = $1`, [
      userId,
    ]);
    expect(ticketRows).toHaveLength(1);
  });
});

describe("H8 system:superadmin is CLI-only", () => {
  async function superadminSetup() {
    const { pool } = await import("../../src/db/pool.js");
    const roleId = await createRole([CAPABILITIES.ADMIN_ALL], {
      name: "system:superadmin",
      isProtected: true,
    });
    await pool.query(`UPDATE roles SET position = 999999999 WHERE id = $1`, [roleId]);
    const holder = await createUser();
    await assignRole(holder, roleId);
    const wildcardActor = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    return { roleId, holder, wildcardActor };
  }

  it("cannot be assigned to a user via the API, even by a wildcard-holding actor", async () => {
    const a = await getApp();
    const { roleId, wildcardActor } = await superadminSetup();
    const target = await createUser();
    const res = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/users/${target}`,
      headers: asUser(wildcardActor),
    });
    expect(res.statusCode).toBe(403);
  });

  it("cannot be removed from a user via the API, even by a wildcard-holding actor", async () => {
    const a = await getApp();
    const { roleId, holder, wildcardActor } = await superadminSetup();
    const res = await a.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}/users/${holder}`,
      headers: asUser(wildcardActor),
    });
    expect(res.statusCode).toBe(403);
  });

  it("cannot be renamed, reordered, or have its capabilities edited via the API", async () => {
    const a = await getApp();
    const { roleId, wildcardActor } = await superadminSetup();

    const rename = await a.inject({
      method: "PATCH",
      url: `/api/roles/${roleId}`,
      headers: asUser(wildcardActor),
      payload: { name: "renamed" },
    });
    expect(rename.statusCode).toBe(403);

    const reorder = await a.inject({
      method: "PATCH",
      url: `/api/roles/${roleId}/position`,
      headers: asUser(wildcardActor),
      payload: { position: 1 },
    });
    expect(reorder.statusCode).toBe(403);

    const caps = await a.inject({
      method: "PUT",
      url: `/api/roles/${roleId}/capabilities`,
      headers: asUser(wildcardActor),
      payload: { capabilities: [{ capability: CAPABILITIES.USERS_READ, state: "allow" }] },
    });
    expect(caps.statusCode).toBe(403);
  });

  it("cannot be deleted via the API", async () => {
    const a = await getApp();
    const { roleId, wildcardActor } = await superadminSetup();
    const res = await a.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}`,
      headers: asUser(wildcardActor),
    });
    expect(res.statusCode).toBe(403);
  });

  it("cannot be minted under this name via role creation", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const res = await a.inject({
      method: "POST",
      url: "/api/roles",
      headers: asUser(actor),
      payload: { name: "system:superadmin", position: 10 },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("H8 is_protected is the real, enforced lockout (not just system:superadmin)", () => {
  async function protectedRoleSetup() {
    const { pool } = await import("../../src/db/pool.js");
    const roleId = await createRole([CAPABILITIES.USERS_READ], {
      name: "ops:break-glass",
      isProtected: true,
    });
    const holder = await createUser();
    await assignRole(holder, roleId);
    const actor = await manager();
    return { roleId, holder, actor, pool };
  }

  it("is fully locked out of assign/unassign/rename/reorder/capabilities/delete/restore/reset-to-default", async () => {
    const a = await getApp();
    const { roleId, holder, actor } = await protectedRoleSetup();
    const target = await createUser();

    const assign = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/users/${target}`,
      headers: asUser(actor),
    });
    expect(assign.statusCode).toBe(403);

    const unassign = await a.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}/users/${holder}`,
      headers: asUser(actor),
    });
    expect(unassign.statusCode).toBe(403);

    const rename = await a.inject({
      method: "PATCH",
      url: `/api/roles/${roleId}`,
      headers: asUser(actor),
      payload: { name: "renamed" },
    });
    expect(rename.statusCode).toBe(403);

    const reorder = await a.inject({
      method: "PATCH",
      url: `/api/roles/${roleId}/position`,
      headers: asUser(actor),
      payload: { position: 1 },
    });
    expect(reorder.statusCode).toBe(403);

    const caps = await a.inject({
      method: "PUT",
      url: `/api/roles/${roleId}/capabilities`,
      headers: asUser(actor),
      payload: { capabilities: [{ capability: CAPABILITIES.USERS_READ, state: "allow" }] },
    });
    expect(caps.statusCode).toBe(403);

    const del = await a.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}`,
      headers: asUser(actor),
    });
    expect(del.statusCode).toBe(403);

    const restore = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/restore`,
      headers: asUser(actor),
    });
    expect(restore.statusCode).toBe(403);

    const reset = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/reset-to-default`,
      headers: asUser(actor),
    });
    expect(reset.statusCode).toBe(403);
  });

  it("is never settable via POST /api/roles, even when the actor tries to pass isProtected in the body", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const res = await a.inject({
      method: "POST",
      url: "/api/roles",
      headers: asUser(actor),
      payload: { name: "a-new-role", position: 10, isProtected: true },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().isProtected).toBe(false);
    const { rows } = await pool.query(`SELECT is_protected FROM roles WHERE id = $1`, [
      res.json().id,
    ]);
    expect(rows[0].is_protected).toBe(false);
  });

  it("is never settable via PATCH /api/roles/:roleId either", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const roleId = await createRole([], { isProtected: false });
    await pool.query(`UPDATE roles SET position = 1 WHERE id = $1`, [roleId]);
    const res = await a.inject({
      method: "PATCH",
      url: `/api/roles/${roleId}`,
      headers: asUser(actor),
      payload: { name: "still-not-protected", isProtected: true },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().isProtected).toBe(false);
    const { rows } = await pool.query(`SELECT is_protected FROM roles WHERE id = $1`, [roleId]);
    expect(rows[0].is_protected).toBe(false);
  });
});

describe("H8 platform-administrator roles are mutable", () => {
  it("a seeded role named 'Platform administrator' is fully mutable via the API", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const roleId = await createRole([CAPABILITIES.ADMIN_ALL], {
      name: "Platform administrator",
      isVisible: true,
      isProtected: false,
    });
    await pool.query(`UPDATE roles SET position = 1 WHERE id = $1`, [roleId]);
    await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);

    const rename = await a.inject({
      method: "PATCH",
      url: `/api/roles/${roleId}`,
      headers: asUser(actor),
      payload: { name: "Platform administrator (renamed)" },
    });
    expect(rename.statusCode).toBe(200);
    expect(rename.json().isProtected).toBe(false);

    const del = await a.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}`,
      headers: asUser(actor),
    });
    expect(del.statusCode).toBe(200);
  });
});

describe("H8 role soft-delete and restore", () => {
  it("rejects assigning a soft-deleted role", async () => {
    const app = await getApp();
    const roleId = await createRole([], { name: "deleted-assignment-target" });
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [roleId]);
    const actor = await manager();
    const userId = await createUser();
    const removed = await app.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}`,
      headers: asUser(actor),
    });
    expect(removed.statusCode).toBe(200);

    const assigned = await app.inject({
      method: "POST",
      url: `/api/roles/${roleId}/users/${userId}`,
      headers: asUser(actor),
    });
    expect(assigned.statusCode).toBe(404);
  });

  it("a soft-deleted role stops granting access immediately, and restore brings it back", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    // The includeDeleted listing shows only seeded roles (H8).
    const roleId = await createRole([CAPABILITIES.USERS_READ], {
      name: "soft-delete-target",
      isSeeded: true,
    });
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [roleId]);
    const member = await createUser();
    await assignRole(member, roleId);

    const { userHasCapability } = await import("../../src/lib/capabilities.js");
    expect(
      await userHasCapability(await authorizationContextFor(member), CAPABILITIES.USERS_READ),
    ).toBe(true);

    const del = await a.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}`,
      headers: asUser(actor),
    });
    expect(del.statusCode).toBe(200);
    expect(
      await userHasCapability(await authorizationContextFor(member), CAPABILITIES.USERS_READ),
    ).toBe(false);

    const list = await a.inject({ method: "GET", url: "/api/roles", headers: asUser(actor) });
    expect(list.json().map((r: { id: number }) => r.id)).not.toContain(roleId);
    const listWithDeleted = await a.inject({
      method: "GET",
      url: "/api/roles?includeDeleted=true",
      headers: asUser(actor),
    });
    expect(listWithDeleted.json().map((r: { id: number }) => r.id)).toContain(roleId);

    const restored = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/restore`,
      headers: asUser(actor),
    });
    expect(restored.statusCode).toBe(200);
    expect(restored.json().deletedAt).toBeNull();
    expect(
      await userHasCapability(await authorizationContextFor(member), CAPABILITIES.USERS_READ),
    ).toBe(true);
  });

  it("restore 409s if another role has since taken the deleted role's exact position", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const roleId = await createRole([], { name: "position-conflict-target" });
    await pool.query(`UPDATE roles SET position = 42 WHERE id = $1`, [roleId]);

    const del = await a.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}`,
      headers: asUser(actor),
    });
    expect(del.statusCode).toBe(200);

    // Another role takes the exact same slot while the first is in the trash.
    const collider = await createRole([], { name: "position-conflict-collider" });
    await pool.query(`UPDATE roles SET position = 42 WHERE id = $1`, [collider]);

    const restore = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/restore`,
      headers: asUser(actor),
    });
    expect(restore.statusCode).toBe(409);
  });

  it("rolls back a role removal whose revoke rule would remove the last wildcard holder", async () => {
    const app = await getApp();
    const { wildcardHolder, roleId, topActor } = await soleWildcardHolderBelowTopActor();
    const sourceRole = await createRole([], { name: "wildcard-revoke-source" });
    const { pool } = await import("../../src/db/pool.js");
    const { userHasCapability } = await import("../../src/lib/capabilities.js");
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [sourceRole]);
    await assignRole(wildcardHolder, sourceRole);
    await pool.query(`UPDATE user_roles SET source = $3 WHERE user_id = $1 AND role_id = $2`, [
      wildcardHolder,
      roleId,
      `role_assigned:${sourceRole}`,
    ]);
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, source_role_id, action)
       VALUES ($1, $2, 'revoke')`,
      [roleId, sourceRole],
    );

    const response = await app.inject({
      method: "DELETE",
      url: `/api/roles/${sourceRole}/users/${wildcardHolder}`,
      headers: asUser(topActor),
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.message).toMatch(/retain one active wildcard holder/i);
    const assignments = await pool.query<{ role_id: number }>(
      `SELECT role_id FROM user_roles WHERE user_id = $1`,
      [wildcardHolder],
    );
    expect(new Set(assignments.rows.map((row) => row.role_id))).toEqual(
      new Set([roleId, sourceRole]),
    );
    expect(
      await userHasCapability(
        await authorizationContextFor(wildcardHolder),
        CAPABILITIES.ADMIN_ALL,
      ),
    ).toBe(true);
  });

  it("deleting a role removing the last wildcard holder still enforces the active-wildcard-holder invariant", async () => {
    const a = await getApp();
    const { roleId, topActor } = await soleWildcardHolderBelowTopActor();

    const res = await a.inject({
      method: "DELETE",
      url: `/api/roles/${roleId}`,
      headers: asUser(topActor),
    });
    expect(res.statusCode).toBe(409);
  });
});

describe("H8 capability-possession authority (independent of the position guard)", () => {
  it.each([
    ["ALLOW", "allow"],
    ["DENY", "deny"],
  ] as const)("cannot set a role's capability to %s unless the actor possesses it themselves", async (_label, state) => {
    const actor = await highPositionManager();
    const role = await createRoleAt(10, `possession-${state}-target`);

    const res = await setCapability(actor, role, CAPABILITIES.ACCREDIT_SCAN, state);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.message).toMatch(/possess/i);
  });

  it("can set a role's capability to INHERIT regardless of possession", async () => {
    const actor = await highPositionManager();
    const role = await createRoleAt(10, "possession-inherit-target", [CAPABILITIES.ACCREDIT_SCAN]);

    const res = await setCapability(actor, role, CAPABILITIES.ACCREDIT_SCAN, "inherit");
    expect(res.statusCode).toBe(200);
  });

  it("can set ALLOW/DENY once the actor already possesses that capability", async () => {
    const actor = await highPositionManager([CAPABILITIES.ACCREDIT_SCAN]);
    const role = await createRoleAt(10, "possession-allow-ok-target");

    const res = await setCapability(actor, role, CAPABILITIES.ACCREDIT_SCAN, "allow");
    expect(res.statusCode).toBe(200);
  });

  it("cannot assign a role to a user if it has an explicit-ALLOW capability the actor doesn't possess", async () => {
    const a = await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const actor = await highPositionManager();
    const role = await createRole([CAPABILITIES.ACCREDIT_SCAN], {
      name: "possession-assign-blocked-target",
    });
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [role]);
    const target = await createUser();

    const res = await a.inject({
      method: "POST",
      url: `/api/roles/${role}/users/${target}`,
      headers: asUser(actor),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.message).toMatch(/possess/i);
  });

  it("can assign a role whose explicit ALLOWs are a subset of the actor's own capabilities", async () => {
    const a = await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const actor = await highPositionManager([CAPABILITIES.ACCREDIT_SCAN]);
    const role = await createRole([CAPABILITIES.ACCREDIT_SCAN], {
      name: "possession-assign-ok-target",
    });
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [role]);
    const target = await createUser();

    const res = await a.inject({
      method: "POST",
      url: `/api/roles/${role}/users/${target}`,
      headers: asUser(actor),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().memberIds).toContain(target);
  });

  it("a wildcard ('*') holder is exempt from the possession guard entirely", async () => {
    const a = await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const actor = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    await raiseToTop(actor);

    const capRole = await createRole([], { name: "possession-wildcard-caps-target" });
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [capRole]);
    const capsRes = await a.inject({
      method: "PUT",
      url: `/api/roles/${capRole}/capabilities`,
      headers: asUser(actor),
      payload: { capabilities: [{ capability: CAPABILITIES.ACCREDIT_SCAN, state: "allow" }] },
    });
    expect(capsRes.statusCode).toBe(200);

    const assignRoleTarget = await createRole([CAPABILITIES.ACCREDIT_SCAN], {
      name: "possession-wildcard-assign-target",
    });
    await pool.query(`UPDATE roles SET position = 11 WHERE id = $1`, [assignRoleTarget]);
    const target = await createUser();
    const assignRes = await a.inject({
      method: "POST",
      url: `/api/roles/${assignRoleTarget}/users/${target}`,
      headers: asUser(actor),
    });
    expect(assignRes.statusCode).toBe(200);
  });
});

describe("H8 default seeded role set", () => {
  // truncateAll wipes migration-seeded rows, so this suite migrates its own database.
  let seedPool: import("pg").Pool | undefined;

  let seedDatabase: string | undefined;

  afterAll(async () => {
    await seedPool?.end();
    if (seedDatabase) await dropDatabase(seedDatabase);
  });

  async function seededRoles() {
    if (!seedPool) {
      const { randomUUID } = await import("node:crypto");
      const pgModule = await import("pg");
      const { migrate } = await import("../../scripts/migrate.js");
      seedDatabase = `hackos_roles_seed_${process.pid}_${randomUUID().replaceAll("-", "")}`;
      await ensureDatabase(seedDatabase);
      await migrate(databaseUrl(seedDatabase));
      seedPool = new pgModule.default.Pool({ connectionString: databaseUrl(seedDatabase) });
    }
    return seedPool;
  }

  it("seeds the composable default catalog with real, exact capability grants per role", async () => {
    const pool = await seededRoles();
    // #2139: nobody reaches the people of past editions until somebody gives that permission.
    const givenApart: string[] = [CAPABILITIES.ADMIN_ALL, CAPABILITIES.CAMPAIGNS_PAST_EDITIONS];
    const eventDirectorCaps = Object.values(CAPABILITIES).filter(
      (cap) => !givenApart.includes(cap),
    );
    const expected: Record<string, string[]> = {
      "Event Director": eventDirectorCaps,
      Organizer: [
        CAPABILITIES.USERS_READ,
        CAPABILITIES.PROJECTS_READ,
        CAPABILITIES.ACCREDIT_SCAN,
        CAPABILITIES.PRESENCE_SCAN,
        CAPABILITIES.ACTIVITY_SCAN,
        CAPABILITIES.LOGISTICS_STATS,
        CAPABILITIES.HELPDESK_OFFER,
        CAPABILITIES.HELPDESK_COVERAGE,
      ],
      Volunteer: [
        CAPABILITIES.ACCREDIT_SCAN,
        CAPABILITIES.PRESENCE_SCAN,
        CAPABILITIES.ACTIVITY_SCAN,
        CAPABILITIES.HELPDESK_OFFER,
      ],
      "Applications Team": [CAPABILITIES.APPLICATIONS_REVIEW],
      "Applications Lead": [
        CAPABILITIES.APPLICATIONS_MANAGE,
        CAPABILITIES.APPLICATIONS_REVIEW,
        CAPABILITIES.APPLICATIONS_DECIDE,
        CAPABILITIES.APPLICATIONS_EDIT_RESPONSE,
      ],
      "Judging Team": [
        CAPABILITIES.PROJECTS_READ,
        CAPABILITIES.QUEUE_OPERATE,
        CAPABILITIES.JUDGE_PANEL,
      ],
      "Judging Coordinator": [
        CAPABILITIES.PROJECTS_READ,
        CAPABILITIES.PROJECTS_EDIT,
        CAPABILITIES.QUEUE_OPERATE,
        CAPABILITIES.QUEUE_ADMIN,
        CAPABILITIES.JUDGE_PANEL,
        CAPABILITIES.JUDGING_EXPORT,
      ],
      "Logistics Team": [
        CAPABILITIES.ACCREDIT_SCAN,
        CAPABILITIES.PRESENCE_SCAN,
        CAPABILITIES.ACTIVITY_SCAN,
        CAPABILITIES.LOGISTICS_STATS,
        CAPABILITIES.INTOLERANCES_MANAGE,
        CAPABILITIES.MEAL_PLANS_EXPORT,
        CAPABILITIES.MEAL_PLANS_MANAGE,
        CAPABILITIES.VENUE_MANAGE,
        CAPABILITIES.PRESENCE_MANAGE,
      ],
      "Hacker Experience": [
        CAPABILITIES.SCHEDULE_MANAGE,
        CAPABILITIES.ANNOUNCEMENTS_MANAGE,
        CAPABILITIES.TV_CONTROL,
        CAPABILITIES.CAMPAIGNS_READ,
        CAPABILITIES.CAMPAIGNS_WRITE,
        CAPABILITIES.CAMPAIGNS_RENDER,
        CAPABILITIES.HELPDESK_COVERAGE,
        CAPABILITIES.HELPDESK_MANAGE,
      ],
      "Sponsors Team": [CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.CHALLENGES_MANAGE],
      Mentor: [CAPABILITIES.HELPDESK_OFFER],
      Sponsor: [CAPABILITIES.HELPDESK_OFFER],
      Hacker: [CAPABILITIES.QUEUE_STATUS, CAPABILITIES.HELPDESK_REQUEST],
    };
    for (const [name, caps] of Object.entries(expected)) {
      const { rows: roleRows } = await pool.query(
        `SELECT id, is_protected, deleted_at FROM roles WHERE name = $1`,
        [name],
      );
      expect(roleRows, `role "${name}" should exist`).toHaveLength(1);
      expect(roleRows[0].is_protected).toBe(false);
      expect(roleRows[0].deleted_at).toBeNull();
      const { rows: capRows } = await pool.query(
        `SELECT capability FROM role_capabilities WHERE role_id = $1 AND state = 'allow' ORDER BY capability`,
        [roleRows[0].id],
      );
      expect(capRows.map((r: { capability: string }) => r.capability).sort()).toEqual(
        [...caps].sort(),
      );
    }
  });

  it("marks only the public-facing default roles is_visible: Organizer/Volunteer/Mentor/Sponsor/Hacker true, the eight internal functional/team roles false", async () => {
    const pool = await seededRoles();
    const visible = ["Organizer", "Volunteer", "Mentor", "Sponsor", "Hacker"];
    const notVisible = [
      "Event Director",
      "Judging Coordinator",
      "Applications Lead",
      "Judging Team",
      "Applications Team",
      "Logistics Team",
      "Hacker Experience",
      "Sponsors Team",
    ];
    const { rows } = await pool.query(
      `SELECT name, is_visible FROM roles WHERE name = ANY($1::text[])`,
      [[...visible, ...notVisible]],
    );
    const byName = new Map(
      rows.map((r: { name: string; is_visible: boolean }) => [r.name, r.is_visible]),
    );
    for (const name of visible) {
      expect(byName.get(name), `${name} should be is_visible = true`).toBe(true);
    }
    for (const name of notVisible) {
      expect(byName.get(name), `${name} should be is_visible = false`).toBe(false);
    }
  });

  it("concentrates decide/override/broadcast capabilities at Event Director, not any functional team role (H8 risk tiering)", async () => {
    const pool = await seededRoles();
    const riskyCapabilities = [
      CAPABILITIES.APPLICATIONS_DECIDE,
      CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE,
      CAPABILITIES.NOTIFICATIONS_SEND,
      CAPABILITIES.ANNOUNCEMENTS_MANAGE,
    ];
    const { rows } = await pool.query(
      `SELECT r.name, rc.capability
         FROM role_capabilities rc
         JOIN roles r ON r.id = rc.role_id
        WHERE rc.state = 'allow' AND rc.capability = ANY($1::text[])
        ORDER BY r.name, rc.capability`,
      [riskyCapabilities],
    );
    const byRole = new Map<string, string[]>();
    for (const row of rows as { name: string; capability: string }[]) {
      byRole.set(row.name, [...(byRole.get(row.name) ?? []), row.capability]);
    }
    // The shared holders are deliberate composable-role design.
    expect([...byRole.keys()].sort()).toEqual(
      ["Applications Lead", "Event Director", "Hacker Experience"].sort(),
    );
    expect(byRole.get("Event Director")?.sort()).toEqual(
      [
        CAPABILITIES.ANNOUNCEMENTS_MANAGE,
        CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE,
        CAPABILITIES.APPLICATIONS_DECIDE,
        CAPABILITIES.NOTIFICATIONS_SEND,
      ].sort(),
    );
    expect(byRole.get("Applications Lead")).toEqual([CAPABILITIES.APPLICATIONS_DECIDE]);
    expect(byRole.get("Hacker Experience")).toEqual([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);

    const { rows: overrideHolders } = await pool.query(
      `SELECT r.name FROM role_capabilities rc
         JOIN roles r ON r.id = rc.role_id
        WHERE rc.state = 'allow'
          AND rc.capability = ANY($1::text[])`,
      [[CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE, CAPABILITIES.NOTIFICATIONS_SEND]],
    );
    expect(new Set(overrideHolders.map((r: { name: string }) => r.name))).toEqual(
      new Set(["Event Director"]),
    );
  });

  it("seeds zero legacy H8 template roles on a fresh install", async () => {
    const pool = await seededRoles();
    const legacyTemplateRoleNames = [
      "Platform administrator",
      "Access administrator",
      "Application supervisor",
      "Application decisions",
      "Application reviewer",
      "Application builder",
      "Judging administrator",
      "Queue operator",
      "Project operator",
      "Logistics supervisor",
      "Accreditation station",
      "Presence station",
      "Activity and meal station",
      "Program manager",
      "Event settings manager",
      "TV operator",
      "Sponsor administrator",
      "Communications manager",
      "Data auditor",
      "Content library manager",
    ];
    const { rows } = await pool.query(`SELECT name FROM roles WHERE name = ANY($1::text[])`, [
      legacyTemplateRoleNames,
    ]);
    expect(rows).toHaveLength(0);

    const { rows: oldDraftRows } = await pool.query(
      `SELECT name FROM roles WHERE name = ANY($1::text[])`,
      [["Event director", "Judge coordinator", "Operations lead", "Volunteer staff"]],
    );
    expect(oldDraftRows).toHaveLength(0);

    const { rows: allRoles } = await pool.query(`SELECT name FROM roles ORDER BY name`);
    expect(allRoles.map((r: { name: string }) => r.name).sort()).toEqual(
      [
        "Event Director",
        "Organizer",
        "Volunteer",
        "Applications Team",
        "Applications Lead",
        "Logistics Team",
        "Hacker Experience",
        "Sponsors Team",
        "Judging Team",
        "Judging Coordinator",
        "Mentor",
        "Hacker",
        "Sponsor",
      ].sort(),
    );
  });

  it("keeps the Sponsor auto-grant role limited to offering help (H61) and positioned below the functional team roles", async () => {
    const pool = await seededRoles();
    const { rows } = await pool.query(`SELECT id, position FROM roles WHERE name = 'Sponsor'`);
    expect(rows).toHaveLength(1);
    const { rows: capRows } = await pool.query(
      `SELECT capability FROM role_capabilities WHERE role_id = $1`,
      [rows[0].id],
    );
    expect(capRows.map((r: { capability: string }) => r.capability)).toEqual([
      CAPABILITIES.HELPDESK_OFFER,
    ]);
    const { rows: dayStaffRows } = await pool.query(
      `SELECT position FROM roles WHERE name = 'Volunteer'`,
    );
    expect(rows[0].position).toBeLessThan(dayStaffRows[0].position);
  });

  it("lets each lead do everything its team does", async () => {
    const pool = await seededRoles();
    const capabilitiesOf = async (seedKey: string) => {
      const { rows } = await pool.query(
        `SELECT rc.capability FROM role_capabilities rc JOIN roles r ON r.id = rc.role_id
          WHERE r.seed_key = $1 AND rc.state = 'allow'`,
        [seedKey],
      );
      return rows.map((r: { capability: string }) => r.capability);
    };
    for (const [lead, team] of [
      ["applications-lead", "applications-team"],
      ["judging-coordinator", "judging-team"],
    ] as const) {
      const teamCapabilities = await capabilitiesOf(team);
      expect(teamCapabilities).not.toHaveLength(0);
      expect(await capabilitiesOf(lead)).toEqual(expect.arrayContaining(teamCapabilities));
    }
  });

  it("orders Applications Lead above Applications Team and Judging Coordinator above Judging Team", async () => {
    const pool = await seededRoles();
    const { rows } = await pool.query(
      `SELECT name, position FROM roles
        WHERE name = ANY($1::text[])`,
      [["Applications Team", "Applications Lead", "Judging Team", "Judging Coordinator"]],
    );
    const positions = new Map<string, number>(
      rows.map((r: { name: string; position: number }) => [r.name, r.position]),
    );
    function positionOf(name: string): number {
      const position = positions.get(name);
      if (position == null) throw new Error(`role "${name}" should exist`);
      return position;
    }
    expect(positionOf("Applications Lead")).toBeGreaterThan(positionOf("Applications Team"));
    expect(positionOf("Judging Coordinator")).toBeGreaterThan(positionOf("Judging Team"));
  });

  it("marks every seeded role is_seeded=true, and snapshots exactly its ALLOW set into role_seed_defaults", async () => {
    const pool = await seededRoles();
    const { rows: unseeded } = await pool.query(`SELECT name FROM roles WHERE NOT is_seeded`);
    expect(unseeded).toEqual([]);

    const { rows: eventDirector } = await pool.query(
      `SELECT r.id, rsd.capabilities
         FROM roles r
         JOIN role_seed_defaults rsd ON rsd.role_id = r.id
        WHERE r.name = 'Event Director'`,
    );
    expect(eventDirector).toHaveLength(1);
    const { rows: liveCaps } = await pool.query(
      `SELECT capability FROM role_capabilities WHERE role_id = $1 AND state = 'allow'`,
      [eventDirector[0].id],
    );
    expect(Object.keys(eventDirector[0].capabilities).sort()).toEqual(
      liveCaps.map((r: { capability: string }) => r.capability).sort(),
    );
    expect(Object.values(eventDirector[0].capabilities)).toEqual(
      Object.keys(eventDirector[0].capabilities).map(() => "allow"),
    );

    const { rows: mentor } = await pool.query(
      `SELECT rsd.capabilities
         FROM roles r
         JOIN role_seed_defaults rsd ON rsd.role_id = r.id
        WHERE r.name = 'Mentor'`,
    );
    expect(mentor).toHaveLength(1);
    expect(mentor[0].capabilities).toEqual({ [CAPABILITIES.HELPDESK_OFFER]: "allow" });

    const { rows: participant } = await pool.query(
      `SELECT rsd.capabilities
         FROM roles r
         JOIN role_seed_defaults rsd ON rsd.role_id = r.id
        WHERE r.name = 'Hacker'`,
    );
    expect(participant).toHaveLength(1);
    expect(participant[0].capabilities).toEqual({
      [CAPABILITIES.QUEUE_STATUS]: "allow",
      [CAPABILITIES.HELPDESK_REQUEST]: "allow",
    });
  });

  it("seeds eight role-assignment-triggered rules that all imply Organizer, and one fires end-to-end", async () => {
    const pool = await seededRoles();
    const { rows: organizerRows } = await pool.query(
      `SELECT id FROM roles WHERE name = 'Organizer'`,
    );
    const organizerId = organizerRows[0].id as number;

    const { rows: implicationRows } = await pool.query(
      `SELECT r.name AS source_name, rr.action, rr.enabled
         FROM role_grant_rules rr
         JOIN roles r ON r.id = rr.source_role_id
        WHERE rr.role_id = $1`,
      [organizerId],
    );
    const impliedBy = implicationRows.map((r: { source_name: string }) => r.source_name).sort();
    expect(impliedBy).toEqual(
      [
        "Applications Lead",
        "Applications Team",
        "Event Director",
        "Hacker Experience",
        "Judging Coordinator",
        "Judging Team",
        "Logistics Team",
        "Sponsors Team",
      ].sort(),
    );
    for (const row of implicationRows as { action: string; enabled: boolean }[]) {
      expect(row.action).toBe("grant");
      expect(row.enabled).toBe(true);
    }

    const { randomUUID } = await import("node:crypto");
    const { rows: userRows } = await pool.query(
      `INSERT INTO users (email, name, email_verified) VALUES ($1, $2, true) RETURNING id`,
      [`seed-implication-${randomUUID()}@test.local`, "Seed Implication Test"],
    );
    const userId = userRows[0].id as number;
    const { rows: eventDirectorRows } = await pool.query(
      `SELECT id FROM roles WHERE name = 'Event Director'`,
    );
    const eventDirectorId = eventDirectorRows[0].id as number;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO user_roles (user_id, role_id, source) VALUES ($1, $2, 'manual')`,
        [userId, eventDirectorId],
      );
      const { applyRoleAssignmentGrantRules } = await import(
        "../../src/modules/access/role-grants.js"
      );
      await applyRoleAssignmentGrantRules(client, userId, eventDirectorId, null);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    const { rows: finalRoles } = await pool.query(
      `SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
      [userId],
    );
    expect(finalRoles.map((r: { name: string }) => r.name).sort()).toEqual([
      "Event Director",
      "Organizer",
    ]);
  });
});

describe("H8 revoke-superadmin's last-active-superadmin guard", () => {
  it("refuses to leave zero active wildcard holders (the guard scripts/revoke-superadmin.mjs mirrors)", async () => {
    const { assertActiveWildcardHolder } = await import(
      "../../src/modules/access/role-authority.js"
    );
    const { withTransaction } = await import("../../src/db/pool.js");
    const soleSuperadmin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);

    await withTransaction(async (client) => {
      await expect(assertActiveWildcardHolder(client, soleSuperadmin)).rejects.toThrow(
        "Role changes must retain one active wildcard holder",
      );
    });

    await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    await withTransaction(async (client) => {
      await expect(assertActiveWildcardHolder(client, soleSuperadmin)).resolves.toBeUndefined();
    });
  });
});

describe("H8 trash/restore panel scoped to seeded roles", () => {
  it("includeDeleted=true excludes a soft-deleted custom role but includes a soft-deleted seeded role", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const customRole = await createRole([], { name: "custom-trash-target" });
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [customRole]);
    const seededRole = await createRole([], { name: "seeded-trash-target", isSeeded: true });
    await pool.query(`UPDATE roles SET position = 11 WHERE id = $1`, [seededRole]);

    for (const roleId of [customRole, seededRole]) {
      const del = await a.inject({
        method: "DELETE",
        url: `/api/roles/${roleId}`,
        headers: asUser(actor),
      });
      expect(del.statusCode).toBe(200);
    }

    const list = await a.inject({
      method: "GET",
      url: "/api/roles?includeDeleted=true",
      headers: asUser(actor),
    });
    const ids = list.json().map((r: { id: number }) => r.id);
    expect(ids).toContain(seededRole);
    expect(ids).not.toContain(customRole);

    const liveList = await a.inject({ method: "GET", url: "/api/roles", headers: asUser(actor) });
    const liveIds = liveList.json().map((r: { id: number }) => r.id);
    expect(liveIds).not.toContain(customRole);
    expect(liveIds).not.toContain(seededRole);
  });

  it("a newly created custom role reports is_seeded=false", async () => {
    const a = await getApp();
    const actor = await manager();
    const created = await a.inject({
      method: "POST",
      url: "/api/roles",
      headers: asUser(actor),
      payload: { name: "brand-new-custom-role", position: 1 },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().isSeeded).toBe(false);
    expect(created.json().seedKey).toBeNull();
  });
});

describe("H8 seed-diff and reset-to-default", () => {
  async function seededRoleWithSnapshot(caps: string[], name = `seed-diff-${crypto.randomUUID()}`) {
    const roleId = await createRole(caps, { name, isSeeded: true });
    await seedRoleDefaults(roleId, Object.fromEntries(caps.map((c) => [c, "allow" as const])));
    return roleId;
  }

  async function driftedSeededRole(actor: number): Promise<number> {
    const { pool } = await import("../../src/db/pool.js");
    const roleId = await seededRoleWithSnapshot([CAPABILITIES.USERS_READ]);
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [roleId]);
    const put = await setCapability(actor, roleId, CAPABILITIES.USERS_READ, "inherit");
    expect(put.statusCode).toBe(200);
    return roleId;
  }

  it("GET .../seed-diff reports isSeeded=false for a non-seeded role", async () => {
    const a = await getApp();
    const actor = await manager();
    const roleId = await createRole([CAPABILITIES.USERS_READ], { name: "not-seeded-diff" });
    const res = await a.inject({
      method: "GET",
      url: `/api/roles/${roleId}/seed-diff`,
      headers: asUser(actor),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      isSeeded: false,
      hasDrifted: false,
      diff: [],
      eventAccess: null,
    });
  });

  it("reports no drift right after seeding", async () => {
    const a = await getApp();
    const actor = await manager();
    const roleId = await seededRoleWithSnapshot([CAPABILITIES.USERS_READ]);
    const res = await a.inject({
      method: "GET",
      url: `/api/roles/${roleId}/seed-diff`,
      headers: asUser(actor),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      isSeeded: true,
      hasDrifted: false,
      diff: [],
      eventAccess: { current: true, default: true },
    });
  });

  it("reports the correct diff after the role's capabilities are edited", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const roleId = await driftedSeededRole(actor);

    const res = await a.inject({
      method: "GET",
      url: `/api/roles/${roleId}/seed-diff`,
      headers: asUser(actor),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      isSeeded: true,
      hasDrifted: true,
      diff: [{ capability: CAPABILITIES.USERS_READ, current: "inherit", default: "allow" }],
      eventAccess: { current: true, default: true },
    });
  });

  it("restores exactly the seed snapshot: drops drift-added capabilities, restores drift-removed ones", async () => {
    const a = await getApp();
    const actor = await createUserWithCapabilities([
      CAPABILITIES.PERMISSIONS_MANAGE,
      CAPABILITIES.USERS_READ,
      CAPABILITIES.PROJECTS_READ,
      CAPABILITIES.AUDIT_READ,
    ]);
    const { pool } = await import("../../src/db/pool.js");
    await raiseToTop(actor);
    const roleId = await seededRoleWithSnapshot([
      CAPABILITIES.USERS_READ,
      CAPABILITIES.PROJECTS_READ,
    ]);
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [roleId]);

    const put = await a.inject({
      method: "PUT",
      url: `/api/roles/${roleId}/capabilities`,
      headers: asUser(actor),
      payload: {
        capabilities: [
          { capability: CAPABILITIES.PROJECTS_READ, state: "allow" },
          { capability: CAPABILITIES.AUDIT_READ, state: "allow" },
        ],
      },
    });
    expect(put.statusCode).toBe(200);

    const reset = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/reset-to-default`,
      headers: asUser(actor),
    });
    expect(reset.statusCode).toBe(200);
    const caps = reset.json().capabilities as { capability: string; state: string }[];
    expect(caps.map((c) => c.capability).sort()).toEqual(
      [CAPABILITIES.USERS_READ, CAPABILITIES.PROJECTS_READ].sort(),
    );
    expect(caps.every((c) => c.state === "allow")).toBe(true);

    const diff = await a.inject({
      method: "GET",
      url: `/api/roles/${roleId}/seed-diff`,
      headers: asUser(actor),
    });
    expect(diff.json()).toEqual({
      isSeeded: true,
      hasDrifted: false,
      diff: [],
      eventAccess: { current: true, default: true },
    });
  });

  it("rejects reset-to-default for a non-seeded role", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const roleId = await createRole([CAPABILITIES.USERS_READ], { name: "not-seeded-reset" });
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [roleId]);
    const res = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/reset-to-default`,
      headers: asUser(actor),
    });
    expect(res.statusCode).toBe(400);
  });

  it("rejects reset-to-default for a seeded role with no snapshot row", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const roleId = await createRole([], { name: "seeded-no-snapshot", isSeeded: true });
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [roleId]);
    const res = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/reset-to-default`,
      headers: asUser(actor),
    });
    expect(res.statusCode).toBe(404);
  });

  it("the capability-possession guard blocks reset-to-default from newly re-granting a capability the actor doesn't possess", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const roleId = await driftedSeededRole(actor);

    const res = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/reset-to-default`,
      headers: asUser(actor),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.message).toMatch(/possess/i);
  });
});

describe("H8 role-grant-rules CRUD API", () => {
  it("creates, lists, updates and deletes a rule, auditing every mutation", async () => {
    const a = await getApp();
    const actor = await highPositionManager([CAPABILITIES.ACCREDIT_SCAN]);
    const role = await createRole([CAPABILITIES.ACCREDIT_SCAN], { name: "grant-rule-target" });
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [role]);

    const created = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: role, triggerEvent: "sponsor.enterprise_linked", action: "grant" },
    });
    expect(created.statusCode).toBe(201);
    const ruleId = created.json().id as number;
    expect(created.json()).toMatchObject({
      roleId: role,
      triggerEvent: "sponsor.enterprise_linked",
      action: "grant",
      enabled: true,
      enterpriseId: null,
    });

    const listed = await a.inject({
      method: "GET",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().map((r: { id: number }) => r.id)).toContain(ruleId);

    const updated = await a.inject({
      method: "PATCH",
      url: `/api/role-grant-rules/${ruleId}`,
      headers: asUser(actor),
      payload: { enabled: false },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().enabled).toBe(false);

    const deleted = await a.inject({
      method: "DELETE",
      url: `/api/role-grant-rules/${ruleId}`,
      headers: asUser(actor),
    });
    expect(deleted.statusCode).toBe(200);

    const audits = await pool.query(
      `SELECT action FROM audit_log WHERE entity_type = 'role_grant_rule' AND entity_id = $1 ORDER BY id`,
      [String(ruleId)],
    );
    expect(audits.rows.map((r) => r.action)).toEqual(["create", "update", "delete"]);
  });

  it("replays grant-rule creation and update once per key", async () => {
    const app = await getApp();
    const actor = await highPositionManager([CAPABILITIES.ACCREDIT_SCAN]);
    const role = await createRole([CAPABILITIES.ACCREDIT_SCAN], { name: "idempotent-rule-role" });
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [role]);

    const created = await expectIdempotentReplay(
      app,
      actor,
      {
        method: "POST",
        url: "/api/role-grant-rules",
        key: "grant-rule-create",
        payload: { roleId: role, triggerEvent: "sponsor.enterprise_linked", action: "grant" },
      },
      201,
      {
        entityType: "role_grant_rule",
        entityId: (body) => Number(body.id),
        action: "create",
      },
    );
    const ruleId = created.json().id as number;

    await expectIdempotentReplay(
      app,
      actor,
      {
        method: "PATCH",
        url: `/api/role-grant-rules/${ruleId}`,
        key: "grant-rule-update",
        payload: { enabled: false },
      },
      200,
      { entityType: "role_grant_rule", entityId: ruleId, action: "update" },
    );

    const { rows } = await pool.query<{ action: string }>(
      `SELECT action FROM audit_log
        WHERE entity_type = 'role_grant_rule' AND entity_id = $1 ORDER BY id`,
      [String(ruleId)],
    );
    expect(rows.map((row) => row.action)).toEqual(["create", "update"]);
  });

  it("filters the list by roleId (H8 per-role Grant Rules tab)", async () => {
    const a = await getApp();
    const actor = await highPositionManager([CAPABILITIES.ACCREDIT_SCAN]);
    const roleA = await createRole([CAPABILITIES.ACCREDIT_SCAN], { name: "grant-rule-filter-a" });
    const roleB = await createRole([CAPABILITIES.ACCREDIT_SCAN], { name: "grant-rule-filter-b" });
    const { pool } = await import("../../src/db/pool.js");
    // `roles.position` is unique.
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [roleA]);
    await pool.query(`UPDATE roles SET position = 11 WHERE id = $1`, [roleB]);

    const ruleA = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: roleA, triggerEvent: "sponsor.enterprise_linked", action: "grant" },
    });
    expect(ruleA.statusCode).toBe(201);
    const ruleB = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: roleB, triggerEvent: "sponsor.enterprise_unlinked", action: "revoke" },
    });
    expect(ruleB.statusCode).toBe(201);

    const filtered = await a.inject({
      method: "GET",
      url: `/api/role-grant-rules?roleId=${roleA}`,
      headers: asUser(actor),
    });
    expect(filtered.statusCode).toBe(200);
    const ids = filtered.json().map((r: { id: number; roleId: number }) => r.roleId);
    expect(ids.every((id: number) => id === roleA)).toBe(true);
    expect(filtered.json().map((r: { id: number }) => r.id)).toContain(ruleA.json().id);
    expect(filtered.json().map((r: { id: number }) => r.id)).not.toContain(ruleB.json().id);
  });

  it("rejects an unknown trigger_event string", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const role = await createRole([], { name: "unknown-trigger-target" });

    const res = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: role, triggerEvent: "made.up_event", action: "grant" },
    });
    expect(res.statusCode).toBe(400);
  });

  it("rejects creating a rule for a role at/above the actor's own highest role", async () => {
    const a = await getApp();
    const actor = await createUserWithCapabilities([CAPABILITIES.PERMISSIONS_MANAGE]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE roles SET position = 5 WHERE id IN (SELECT role_id FROM user_roles WHERE user_id = $1)`,
      [actor],
    );
    const highRole = await createRole([], { name: "above-actor-role" });
    await pool.query(`UPDATE roles SET position = 999999 WHERE id = $1`, [highRole]);

    const res = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: highRole, triggerEvent: "sponsor.enterprise_linked", action: "grant" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("rejects creating a rule granting a role with capabilities the actor doesn't possess", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const role = await createRole([CAPABILITIES.ACCREDIT_SCAN], {
      name: "unpossessed-capability-role",
    });
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [role]);

    const res = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: role, triggerEvent: "sponsor.enterprise_linked", action: "grant" },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.message).toMatch(/possess/i);
  });

  it("rejects targeting a protected role", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const protectedRole = await createRole([], {
      name: "protected-grant-rule-target",
      isProtected: true,
    });

    const res = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: {
        roleId: protectedRole,
        triggerEvent: "sponsor.enterprise_linked",
        action: "grant",
      },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("H8 giving a role to everyone who has another", () => {
  async function setUp() {
    const actor = await highPositionManager();
    const source = await createRoleAt(20, "from-role-source");
    const target = await createRoleAt(10, "from-role-target");
    const [first, second, outsider] = [await createUser(), await createUser(), await createUser()];
    for (const userId of [first, second]) await assignRole(userId, source);
    return { actor, source, target, first, second, outsider };
  }

  async function give(actor: number, roleId: number, payload: object) {
    const a = await getApp();
    return a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/members-from-role`,
      headers: asUser(actor),
      payload,
    });
  }

  async function assignTo(actor: number, roleId: number, userId: number) {
    const a = await getApp();
    const res = await a.inject({
      method: "POST",
      url: `/api/roles/${roleId}/users/${userId}`,
      headers: asUser(actor),
    });
    expect(res.statusCode).toBe(200);
  }

  async function holds(userId: number, roleId: number) {
    const { pool } = await import("../../src/db/pool.js");
    const { rowCount } = await pool.query(
      `SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`,
      [userId, roleId],
    );
    return rowCount === 1;
  }

  it("adds only the members missing, with an audit row each and the roles it implies", async () => {
    const { actor, source, target, first, second, outsider } = await setUp();
    const implied = await createRoleAt(5, "from-role-implied");
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, source_role_id, action) VALUES ($1, $2, 'grant')`,
      [implied, target],
    );
    await assignRole(first, target);

    const res = await give(actor, target, { sourceRoleId: source });

    expect(res.statusCode).toBe(200);
    expect(res.json().added).toBe(1);
    expect(res.json().role.memberIds).toEqual([first, second].sort((a, b) => a - b));
    expect(await holds(outsider, target)).toBe(false);
    expect(await holds(second, implied)).toBe(true);
    const { rows } = await pool.query(
      `SELECT actor_id, after FROM audit_log
        WHERE entity_type = 'role' AND entity_id = $1 AND action = 'assign_user'`,
      [String(target)],
    );
    expect(rows).toEqual([{ actor_id: actor, after: { userId: second, sourceRoleId: source } }]);

    const again = await give(actor, target, { sourceRoleId: source });
    expect(again.json().added).toBe(0);
  });

  it("leaves out whoever gets the other role later", async () => {
    const { actor, source, target, outsider } = await setUp();
    await give(actor, target, { sourceRoleId: source });
    await assignTo(actor, source, outsider);
    expect(await holds(outsider, target)).toBe(false);
  });

  it("changes nothing when it is refused", async () => {
    const { actor, source, target, first } = await setUp();
    const beyond = await createRoleAt(11, "from-role-beyond", [CAPABILITIES.APPLICATIONS_DECIDE]);
    expect((await give(actor, beyond, { sourceRoleId: source })).statusCode).toBe(403);
    expect(await holds(first, beyond)).toBe(false);
    expect((await give(actor, target, { sourceRoleId: target })).statusCode).toBe(400);
    expect((await give(actor, target, { sourceRoleId: 999_999 })).statusCode).toBe(404);
    expect((await give(first, target, { sourceRoleId: source })).statusCode).toBe(403);
  });
});

describe("H8 a role taken away by hand", () => {
  async function setUp() {
    const { pool, withTransaction } = await import("../../src/db/pool.js");
    const { applyRoleGrantRule } = await import("../../src/modules/access/role-grants.js");
    const actor = await highPositionManager();
    const roleId = await createRoleAt(10, "taken-away");
    const [userId, other] = [await createUser(), await createUser()];
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, trigger_event, action) VALUES ($1, $2, 'grant')`,
      [roleId, TRIGGER_EVENTS.SPONSOR_ENTERPRISE_LINKED],
    );
    const link = (id: number) =>
      withTransaction((client) =>
        applyRoleGrantRule(client, id, TRIGGER_EVENTS.SPONSOR_ENTERPRISE_LINKED),
      );
    const change = async (method: "POST" | "DELETE") => {
      const a = await getApp();
      const res = await a.inject({
        method,
        url: `/api/roles/${roleId}/users/${userId}`,
        headers: asUser(actor),
      });
      expect(res.statusCode).toBe(200);
    };
    const holders = async () => {
      const { rows } = await pool.query<{ user_id: number }>(
        `SELECT user_id FROM user_roles WHERE role_id = $1 ORDER BY user_id`,
        [roleId],
      );
      return rows.map((row) => row.user_id);
    };
    return { pool, actor, roleId, userId, other, link, change, holders };
  }

  it("is not given back by a rule, and nobody else is affected", async () => {
    const { userId, other, link, change, holders } = await setUp();
    await link(userId);
    expect(await holders()).toEqual([userId]);
    await change("DELETE");
    await link(userId);
    await link(other);
    expect(await holders()).toEqual([other]);
  });

  it("is not given back by another role that implies it", async () => {
    const { pool, actor, roleId, userId, link, change, holders } = await setUp();
    await link(userId);
    await change("DELETE");
    const source = await createRoleAt(9, "taken-away-source");
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, source_role_id, action) VALUES ($1, $2, 'grant')`,
      [roleId, source],
    );
    const a = await getApp();
    const res = await a.inject({
      method: "POST",
      url: `/api/roles/${source}/users/${userId}`,
      headers: asUser(actor),
    });
    expect(res.statusCode).toBe(200);
    expect(await holders()).toEqual([]);
  });

  it("comes back when somebody gives it by hand, and rules work again from then on", async () => {
    const { pool, userId, link, change, holders } = await setUp();
    await link(userId);
    await change("DELETE");
    await change("POST");
    expect(await holders()).toEqual([userId]);
    await pool.query(`DELETE FROM user_roles WHERE user_id = $1`, [userId]);
    await link(userId);
    expect(await holders()).toEqual([userId]);
  });

  it("does not count a role that a rule took away", async () => {
    const { pool, userId, roleId, link, holders } = await setUp();
    const { withTransaction } = await import("../../src/db/pool.js");
    const { applyRoleGrantRule } = await import("../../src/modules/access/role-grants.js");
    await link(userId);
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, trigger_event, action) VALUES ($1, $2, 'revoke')`,
      [roleId, TRIGGER_EVENTS.SPONSOR_ENTERPRISE_UNLINKED],
    );
    await withTransaction((client) =>
      applyRoleGrantRule(client, userId, TRIGGER_EVENTS.SPONSOR_ENTERPRISE_UNLINKED),
    );
    expect(await holders()).toEqual([]);
    await link(userId);
    expect(await holders()).toEqual([userId]);
  });
});

describe("H8 role-assignment-triggered grant rules", () => {
  it("fires on assignment: assigning the source role also grants the implied role, audited", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const sourceRole = await createRole([], { name: "implies-target-source" });
    const targetRole = await createRole([], { name: "implies-target-target" });
    await pool.query(`UPDATE roles SET position = 20 WHERE id = $1`, [sourceRole]);
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [targetRole]);

    const created = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: targetRole, sourceRoleId: sourceRole, action: "grant" },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      roleId: targetRole,
      sourceRoleId: sourceRole,
      triggerEvent: null,
      action: "grant",
    });

    const userId = await createUser();
    const assigned = await a.inject({
      method: "POST",
      url: `/api/roles/${sourceRole}/users/${userId}`,
      headers: asUser(actor),
    });
    expect(assigned.statusCode).toBe(200);

    const { rows } = await pool.query(
      `SELECT role_id FROM user_roles WHERE user_id = $1 ORDER BY role_id`,
      [userId],
    );
    expect(rows.map((r: { role_id: number }) => r.role_id).sort()).toEqual(
      [sourceRole, targetRole].sort(),
    );

    const audits = await pool.query(
      `SELECT action, source FROM audit_log
        WHERE entity_type = 'role' AND entity_id = $1 AND action = 'assign_user'
        ORDER BY id`,
      [String(targetRole)],
    );
    expect(audits.rows.some((r) => r.source === "system")).toBe(true);
  });

  it("revokes the implied role on removal when nothing else justifies it, via a matching revoke rule", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const sourceRole = await createRole([], { name: "revoke-source" });
    const targetRole = await createRole([], { name: "revoke-target" });
    await pool.query(`UPDATE roles SET position = 20 WHERE id = $1`, [sourceRole]);
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [targetRole]);

    const grantRule = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: targetRole, sourceRoleId: sourceRole, action: "grant" },
    });
    expect(grantRule.statusCode).toBe(201);
    const revokeRule = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: targetRole, sourceRoleId: sourceRole, action: "revoke" },
    });

    expect(revokeRule.statusCode).toBe(201);

    const userId = await createUser();
    const assigned = await a.inject({
      method: "POST",
      url: `/api/roles/${sourceRole}/users/${userId}`,
      headers: asUser(actor),
    });
    expect(assigned.statusCode).toBe(200);
    const midway = await pool.query(`SELECT role_id FROM user_roles WHERE user_id = $1`, [userId]);
    expect(midway.rows.map((r: { role_id: number }) => r.role_id).sort()).toEqual(
      [sourceRole, targetRole].sort(),
    );

    const remove = () =>
      a.inject({
        method: "DELETE",
        url: `/api/roles/${sourceRole}/users/${userId}`,
        headers: asUser(actor),
      });
    const results = await Promise.all([remove(), remove()]);
    expect(results.map((result) => result.statusCode)).toEqual([200, 200]);

    const auditRows = await pool.query(
      `SELECT id FROM audit_log
        WHERE entity_type = 'role' AND entity_id = $1 AND action = 'remove_user'`,
      [String(sourceRole)],
    );
    expect(auditRows.rows).toHaveLength(1);

    const after = await pool.query(`SELECT role_id FROM user_roles WHERE user_id = $1`, [userId]);
    expect(after.rows.map((r: { role_id: number }) => r.role_id)).toEqual([]);
  });

  it("does NOT revoke the implied role on removal when another held role still implies it", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const sourceA = await createRole([], { name: "revoke-safety-a" });
    const sourceB = await createRole([], { name: "revoke-safety-b" });
    const targetRole = await createRole([], { name: "revoke-safety-target" });
    await pool.query(`UPDATE roles SET position = 30 WHERE id = $1`, [sourceA]);
    await pool.query(`UPDATE roles SET position = 20 WHERE id = $1`, [sourceB]);
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [targetRole]);

    await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: targetRole, sourceRoleId: sourceA, action: "grant" },
    });
    await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: targetRole, sourceRoleId: sourceA, action: "revoke" },
    });
    await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: targetRole, sourceRoleId: sourceB, action: "grant" },
    });

    const userId = await createUser();
    await a.inject({
      method: "POST",
      url: `/api/roles/${sourceA}/users/${userId}`,
      headers: asUser(actor),
    });
    await a.inject({
      method: "POST",
      url: `/api/roles/${sourceB}/users/${userId}`,
      headers: asUser(actor),
    });

    await a.inject({
      method: "DELETE",
      url: `/api/roles/${sourceA}/users/${userId}`,
      headers: asUser(actor),
    });

    const { rows } = await pool.query(`SELECT role_id FROM user_roles WHERE user_id = $1`, [
      userId,
    ]);
    expect(rows.map((r: { role_id: number }) => r.role_id).sort()).toEqual(
      [sourceB, targetRole].sort(),
    );
  });

  it("does NOT revoke a manually-assigned implied role even when a revoke rule matches", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const sourceRole = await createRole([], { name: "manual-guard-source" });
    const targetRole = await createRole([], { name: "manual-guard-target" });
    await pool.query(`UPDATE roles SET position = 20 WHERE id = $1`, [sourceRole]);
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [targetRole]);

    await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: targetRole, sourceRoleId: sourceRole, action: "revoke" },
    });

    const userId = await createUser();
    await a.inject({
      method: "POST",
      url: `/api/roles/${targetRole}/users/${userId}`,
      headers: asUser(actor),
    });
    await a.inject({
      method: "POST",
      url: `/api/roles/${sourceRole}/users/${userId}`,
      headers: asUser(actor),
    });
    await a.inject({
      method: "DELETE",
      url: `/api/roles/${sourceRole}/users/${userId}`,
      headers: asUser(actor),
    });

    const { rows } = await pool.query(`SELECT role_id, source FROM user_roles WHERE user_id = $1`, [
      userId,
    ]);
    expect(rows.map((r: { role_id: number }) => r.role_id)).toEqual([targetRole]);
    expect(rows[0].source).toBe("manual");
  });

  it("keeps a legacy enterprise-scoped assignment rule from granting a global entitlement", async () => {
    const app = await getApp();
    const actor = await highPositionManager();
    const sourceRole = await createRole([], { name: "legacy-scoped-rule-source" });
    const targetRole = await createRole([], { name: "legacy-scoped-rule-target" });
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE roles SET position = 20 WHERE id = $1`, [sourceRole]);
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [targetRole]);
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO enterprises (name) VALUES ('Legacy Rule Co') RETURNING id`,
    );
    const enterpriseId = rows[0]?.id;
    if (enterpriseId === undefined) throw new Error("Enterprise fixture was not created");
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, source_role_id, action, enterprise_id)
       VALUES ($1, $2, 'grant', $3)`,
      [targetRole, sourceRole, enterpriseId],
    );

    const user = await createUser();
    const assignment = await app.inject({
      method: "POST",
      url: `/api/roles/${sourceRole}/users/${user}`,
      headers: asUser(actor),
    });
    expect(assignment.statusCode).toBe(200);
    const assignments = await pool.query<{ role_id: number }>(
      `SELECT role_id FROM user_roles WHERE user_id = $1`,
      [user],
    );
    expect(assignments.rows).toEqual([{ role_id: sourceRole }]);
  });

  it("takes no company of another edition, and still switches off a rule that has one", async () => {
    const app = await getApp();
    const actor = await highPositionManager();
    const roleId = await createRole([], { name: "old-company-rule-target" });
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [roleId]);
    await pool.query(
      `INSERT INTO editions (event_key, name, status) VALUES ('old', 'Old', 'active')`,
    );
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO enterprises (name, event_key) VALUES ('Old Edition Co', 'old') RETURNING id`,
    );
    const enterpriseId = rows[0]?.id;
    const triggerEvent = TRIGGER_EVENTS.SPONSOR_ENTERPRISE_LINKED;
    const create = await app.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId, action: "grant", enterpriseId, triggerEvent },
    });
    expect(create.statusCode).toBe(404);

    const { rows: kept } = await pool.query<{ id: number }>(
      `INSERT INTO role_grant_rules (role_id, trigger_event, action, enabled, enterprise_id)
       VALUES ($1, $2, 'grant', true, $3) RETURNING id`,
      [roleId, triggerEvent, enterpriseId],
    );
    const off = await app.inject({
      method: "PATCH",
      url: `/api/role-grant-rules/${kept[0]?.id}`,
      headers: asUser(actor),
      payload: { enabled: false },
    });
    expect(off.statusCode).toBe(200);
    expect(off.json()).toMatchObject({ enabled: false, enterpriseId });
  });

  it("refuses enterprise scope on a role assignment rule during creation and editing", async () => {
    const app = await getApp();
    const actor = await highPositionManager();
    const sourceRoleId = await createRole([], { name: "scoped-rule-source" });
    const roleId = await createRole([], { name: "scoped-rule-target" });
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE roles SET position = 20 WHERE id = $1`, [sourceRoleId]);
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [roleId]);
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO enterprises (name) VALUES ('Scoped Rule Co') RETURNING id`,
    );
    const enterpriseId = rows[0]?.id;
    if (enterpriseId === undefined) throw new Error("Enterprise fixture was not created");

    const createRule = (trigger: { sourceRoleId: number } | { triggerEvent: string }) =>
      app.inject({
        method: "POST",
        url: "/api/role-grant-rules",
        headers: asUser(actor),
        payload: { roleId, action: "grant", enterpriseId, ...trigger },
      });
    const badCreate = await createRule({ sourceRoleId });
    expect(badCreate.statusCode).toBe(400);
    expect(badCreate.json().error.message).toMatch(/company scope/i);

    const valid = await createRule({ triggerEvent: TRIGGER_EVENTS.SPONSOR_ENTERPRISE_LINKED });
    expect(valid.statusCode).toBe(201);
    const url = `/api/role-grant-rules/${valid.json().id}`;
    const badEdit = await app.inject({
      method: "PATCH",
      url,
      headers: asUser(actor),
      payload: { sourceRoleId },
    });
    expect(badEdit.statusCode).toBe(400);
    expect(badEdit.json().error.message).toMatch(/company scope/i);

    const edit = await app.inject({
      method: "PATCH",
      url,
      headers: asUser(actor),
      payload: { sourceRoleId, enterpriseId: null },
    });
    expect(edit.statusCode).toBe(200);
    expect(edit.json()).toMatchObject({ sourceRoleId, enterpriseId: null, triggerEvent: null });

    const cleared = await app.inject({
      method: "PATCH",
      url,
      headers: asUser(actor),
      payload: { sourceRoleId: null },
    });
    expect(cleared.statusCode).toBe(400);

    const backToEvent = await app.inject({
      method: "PATCH",
      url,
      headers: asUser(actor),
      payload: { triggerEvent: TRIGGER_EVENTS.SPONSOR_ENTERPRISE_LINKED },
    });
    expect(backToEvent.statusCode).toBe(200);
    expect(backToEvent.json()).toMatchObject({
      sourceRoleId: null,
      triggerEvent: TRIGGER_EVENTS.SPONSOR_ENTERPRISE_LINKED,
    });
  });

  it("rejects a rule with both triggerEvent and sourceRoleId set", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const role = await createRole([], { name: "both-trigger-fields" });
    const source = await createRole([], { name: "both-trigger-fields-source" });
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [role]);
    await pool.query(`UPDATE roles SET position = 11 WHERE id = $1`, [source]);

    const res = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: {
        roleId: role,
        triggerEvent: "sponsor.enterprise_linked",
        sourceRoleId: source,
        action: "grant",
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it.each([
    ["a rule with neither triggerEvent nor sourceRoleId set", () => ({})],
    ["sourceRoleId equal to roleId (self-implication)", (role: number) => ({ sourceRoleId: role })],
  ])("rejects %s", async (_reason, ruleFields) => {
    const a = await getApp();
    const actor = await highPositionManager();
    const role = await createRoleAt(10, "invalid-rule-target");

    const res = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: role, ...ruleFields(role), action: "grant" },
    });
    expect(res.statusCode).toBe(400);
  });

  it("rejects a rule that would create a cycle of role implications", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const { pool } = await import("../../src/db/pool.js");
    const roleA = await createRole([], { name: "cycle-a" });
    const roleB = await createRole([], { name: "cycle-b" });
    const roleC = await createRole([], { name: "cycle-c" });
    await pool.query(`UPDATE roles SET position = 30 WHERE id = $1`, [roleA]);
    await pool.query(`UPDATE roles SET position = 20 WHERE id = $1`, [roleB]);
    await pool.query(`UPDATE roles SET position = 10 WHERE id = $1`, [roleC]);

    const ab = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: roleB, sourceRoleId: roleA, action: "grant" },
    });
    expect(ab.statusCode).toBe(201);
    const bc = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: roleC, sourceRoleId: roleB, action: "grant" },
    });
    expect(bc.statusCode).toBe(201);

    const ca = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: roleA, sourceRoleId: roleC, action: "grant" },
    });
    expect(ca.statusCode).toBe(400);
  });

  it("applies the same role-mutation authority guard to sourceRoleId rule creation as to triggerEvent rules", async () => {
    const a = await getApp();
    const actor = await createUserWithCapabilities([CAPABILITIES.PERMISSIONS_MANAGE]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE roles SET position = 5 WHERE id IN (SELECT role_id FROM user_roles WHERE user_id = $1)`,
      [actor],
    );
    const source = await createRole([], { name: "authority-guard-source" });
    const highRole = await createRole([], { name: "authority-guard-target" });
    await pool.query(`UPDATE roles SET position = 999999 WHERE id = $1`, [highRole]);

    const res = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: highRole, sourceRoleId: source, action: "grant" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("rejects a sourceRoleId rule whose source role is protected", async () => {
    const a = await getApp();
    const actor = await highPositionManager();
    const protectedSource = await createRole([], {
      name: "protected-source-role",
      isProtected: true,
    });
    const target = await createRole([], { name: "protected-source-target" });

    const res = await a.inject({
      method: "POST",
      url: "/api/role-grant-rules",
      headers: asUser(actor),
      payload: { roleId: target, sourceRoleId: protectedSource, action: "grant" },
    });
    expect(res.statusCode).toBe(403);
  });
});
