import "./env.js";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { requestAnonymization } from "../exports/fixtures.js";
import {
  assignRole,
  createRole,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";

/** H8, H53, H54: hidden operational role names must not survive anonymization. */

const getApp = useTestApp();
let app: App;

beforeEach(async () => {
  app = await getApp();
});

async function auditedRetainedRoles(): Promise<string[] | undefined> {
  const { pool } = await import("../../src/db/pool.js");
  const { rows } = await pool.query<{ after: { retainedRoles?: string[] } }>(
    `SELECT after FROM audit_log
      WHERE entity_type = 'anonymous_participant' AND action = 'anonymized'
      ORDER BY id DESC LIMIT 1`,
  );
  expect(rows).toHaveLength(1);
  return rows[0]?.after?.retainedRoles;
}

describe("anonymization strips non-visible role assignments (H8, H53, H54)", () => {
  it("keeps only the visible role's name in the permanent audit trail and drops every user_roles row", async () => {
    const admin = await createUserWithCapabilities(["*"]);
    const target = await createUser({ name: "Real Person", email: "person@example.test" });
    const { pool } = await import("../../src/db/pool.js");

    const visibleRole = await createRole([], { name: "Staff", isVisible: true });
    const hiddenRole = await createRole([], { name: "Door Operator", isVisible: false });
    await assignRole(target, visibleRole);
    await assignRole(target, hiddenRole);

    await requestAnonymization(app, admin, target);

    const { rows: userRows } = await pool.query(`SELECT id FROM users WHERE id = $1`, [target]);
    expect(userRows).toHaveLength(0);
    const { rows: roleRows } = await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1`, [
      target,
    ]);
    expect(roleRows).toHaveLength(0);

    const retainedRoles = await auditedRetainedRoles();
    expect(retainedRoles).toEqual(["Staff"]);
    expect(retainedRoles).not.toContain("Door Operator");
  });

  it("retains every visible role name when a user holds more than one", async () => {
    const admin = await createUserWithCapabilities(["*"]);
    const target = await createUser({ name: "Multi Role", email: "multi@example.test" });

    const staffRole = await createRole([], { name: "Staff", isVisible: true });
    const mentorRole = await createRole([], { name: "Mentor", isVisible: true });
    await assignRole(target, staffRole);
    await assignRole(target, mentorRole);

    await requestAnonymization(app, admin, target);

    const retainedRoles = await auditedRetainedRoles();
    expect(new Set(retainedRoles)).toEqual(new Set(["Staff", "Mentor"]));
  });

  it("retains no role names when the user only ever held hidden roles", async () => {
    const admin = await createUserWithCapabilities(["*"]);
    const target = await createUser({ name: "Hidden Only", email: "hidden@example.test" });

    const hiddenRole = await createRole([], { name: "Door Operator", isVisible: false });
    await assignRole(target, hiddenRole);

    await requestAnonymization(app, admin, target);

    const retainedRoles = await auditedRetainedRoles();
    expect(retainedRoles).toEqual([]);
  });
});
