import "./env.js";
import { describe, expect, it, vi } from "vitest";
import { assignRole, createRole, createUser, useTestApp } from "../helpers.js";

const getApp = useTestApp();

type RuleSeed = [role: string, source: string, action: "grant" | "revoke"];

const RULES: RuleSeed[] = [
  ["T1", "S1", "revoke"],
  ["J", "S1", "revoke"],
  ["T1", "S3", "grant"],
  ["T2", "T1", "revoke"],
  ["X", "J", "grant"],
  ["X", "S2", "revoke"],
];

const REMOVALS: [user: string, role: string][] = [
  ["multiLevel", "S1"],
  ["multiLevel", "T1"],
  ["manual", "S1"],
  ["justified", "S1"],
  ["justifierLostFirst", "S1"],
  ["justifierLostFirst", "S2"],
  ["justifierKept", "S2"],
  ["justifierKept", "S1"],
];

async function seedWorld() {
  const { pool } = await import("../../src/db/pool.js");
  const roles = new Map<string, number>();
  for (const label of ["S1", "S2", "S3", "T1", "T2", "J", "X"]) {
    roles.set(label, await createRole([], { name: `${label}-${crypto.randomUUID()}` }));
  }
  const users = new Map<string, number>();
  for (const label of [
    "multiLevel",
    "manual",
    "justified",
    "justifierLostFirst",
    "justifierKept",
  ]) {
    users.set(label, await createUser());
  }
  for (const [role, source, action] of RULES) {
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, source_role_id, action) VALUES ($1, $2, $3)`,
      [roles.get(role), roles.get(source), action],
    );
  }
  const hold = async (user: string, role: string, source: string) => {
    await assignRole(users.get(user) as number, roles.get(role) as number);
    await pool.query(`UPDATE user_roles SET source = $3 WHERE user_id = $1 AND role_id = $2`, [
      users.get(user),
      roles.get(role),
      source,
    ]);
  };
  await hold("multiLevel", "T1", "role_assigned:S1");
  await hold("multiLevel", "T2", "role_assigned:T1");
  await hold("manual", "T1", "manual");
  await hold("manual", "T2", "role_assigned:T1");
  await hold("justified", "T1", "role_assigned:S1");
  await hold("justified", "S3", "manual");
  for (const user of ["justifierLostFirst", "justifierKept"]) {
    await hold(user, "J", "role_assigned:S1");
    await hold(user, "X", "role_assigned:J");
  }
  return { roles, users };
}

async function outcome(world: Awaited<ReturnType<typeof seedWorld>>, afterAuditId: number) {
  const { pool } = await import("../../src/db/pool.js");
  const roleLabel = new Map([...world.roles].map(([label, id]) => [String(id), label]));
  const userLabel = new Map([...world.users].map(([label, id]) => [id, label]));
  const held = await pool.query(
    `SELECT user_id, role_id FROM user_roles WHERE user_id = ANY($1::int[])`,
    [[...world.users.values()]],
  );
  const audit = await pool.query(
    `SELECT entity_id, before FROM audit_log
      WHERE entity_type = 'role' AND action = 'remove_user' AND id > $1 ORDER BY id`,
    [afterAuditId],
  );
  return {
    held: held.rows
      .map((row) => `${userLabel.get(row.user_id)}:${roleLabel.get(String(row.role_id))}`)
      .sort(),
    audit: audit.rows
      .map(
        (row) =>
          `${roleLabel.get(row.entity_id)}:${userLabel.get(row.before.userId)}:${roleLabel.get(String(row.before.sourceRoleId))}`,
      )
      .sort(),
  };
}

async function lastAuditId() {
  const { pool } = await import("../../src/db/pool.js");
  const { rows } = await pool.query(`SELECT COALESCE(MAX(id), 0)::int AS id FROM audit_log`);
  return rows[0].id as number;
}

describe("applyRoleAssignmentRevokeRulesMany (H8)", () => {
  it("matches sequential single-removal application for multi-role, multi-level cascades", async () => {
    await getApp();
    const { withTransaction } = await import("../../src/db/pool.js");
    const { applyRoleAssignmentRevokeRules, applyRoleAssignmentRevokeRulesMany } = await import(
      "../../src/modules/identity/role-grants.js"
    );
    const toRemovals = (world: Awaited<ReturnType<typeof seedWorld>>) =>
      REMOVALS.map(([user, role]) => ({
        userId: world.users.get(user) as number,
        removedRoleId: world.roles.get(role) as number,
      }));

    const sequentialWorld = await seedWorld();
    let mark = await lastAuditId();
    await withTransaction(async (client) => {
      for (const removal of toRemovals(sequentialWorld)) {
        await applyRoleAssignmentRevokeRules(client, removal.userId, removal.removedRoleId, null);
      }
    });
    const sequential = await outcome(sequentialWorld, mark);

    const batchedWorld = await seedWorld();
    mark = await lastAuditId();
    await withTransaction(async (client) => {
      await applyRoleAssignmentRevokeRulesMany(client, toRemovals(batchedWorld), null);
    });
    const batched = await outcome(batchedWorld, mark);

    expect(batched).toEqual(sequential);
    expect(batched.held).toEqual(
      expect.arrayContaining([
        "manual:T1",
        "manual:T2",
        "justified:T1",
        "justified:S3",
        "justifierKept:X",
      ]),
    );
    expect(batched.held).not.toContain("multiLevel:T1");
    expect(batched.held).not.toContain("multiLevel:T2");
    expect(batched.held).not.toContain("justifierLostFirst:X");
    expect(batched.audit.length).toBeGreaterThan(0);
  });

  it("keeps the query count constant as removals of distinct users grow", async () => {
    await getApp();
    const { withTransaction } = await import("../../src/db/pool.js");
    const { applyRoleAssignmentRevokeRulesMany } = await import(
      "../../src/modules/identity/role-grants.js"
    );
    const world = await seedWorld();
    const source = world.roles.get("S1") as number;
    const extra: number[] = [];
    for (let i = 0; i < 12; i++) {
      const userId = await createUser();
      await assignRole(userId, world.roles.get("T1") as number);
      extra.push(userId);
    }
    const countFor = (userIds: number[]) =>
      withTransaction(async (client) => {
        const spy = vi.spyOn(client, "query");
        try {
          await applyRoleAssignmentRevokeRulesMany(
            client,
            userIds.map((userId) => ({ userId, removedRoleId: source })),
            null,
          );
          return spy.mock.calls.length;
        } finally {
          spy.mockRestore();
        }
      });
    const one = await countFor(extra.slice(0, 1));
    const many = await countFor(extra.slice(1));
    expect(many).toBe(one);
  });
});
