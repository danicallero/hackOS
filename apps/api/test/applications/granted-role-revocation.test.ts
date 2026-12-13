import "./env.js";
import { beforeEach, describe, expect, it } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import { createRole, createUser, useTestApp } from "../helpers.js";
import { createApplication, createResponse } from "./fixtures.js";

// H12/H15: lifecycle sweeps revoke application-granted roles in one statement
// and still cascade the revoke rules of every role they remove.

const getApp = useTestApp();

beforeEach(async () => {
  await getApp();
});

async function grantRole(applicationId: number, roleId: number) {
  await pool.query(
    `INSERT INTO application_grants_roles (application_id, role_id) VALUES ($1, $2)`,
    [applicationId, roleId],
  );
}

async function holdRole(userId: number, roleId: number, source: string) {
  await pool.query(`INSERT INTO user_roles (user_id, role_id, source) VALUES ($1, $2, $3)`, [
    userId,
    roleId,
    source,
  ]);
}

const heldRoles = (userId: number) =>
  pool
    .query<{ role_id: number }>(
      `SELECT role_id FROM user_roles WHERE user_id = $1 ORDER BY role_id`,
      [userId],
    )
    .then((result) => result.rows.map((row) => row.role_id));

describe("revokeApplicationGrantedRolesMany", () => {
  it("revokes per user, keeps roles another confirmed form still grants, and cascades revoke rules", async () => {
    const { revokeApplicationGrantedRolesMany } = await import(
      "../../src/modules/applications/internal.js"
    );
    const participant = await createRole();
    const dependent = await createRole();
    const first = await createApplication();
    const second = await createApplication();
    await grantRole(first, participant);
    await grantRole(second, participant);
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, action, source_role_id) VALUES ($1, 'revoke', $2)`,
      [dependent, participant],
    );
    const sole = await createUser();
    const shared = await createUser();
    await createResponse(sole, first, { status: "accepted" });
    await createResponse(shared, first, { status: "accepted" });
    await createResponse(shared, second, { status: "confirmed" });
    for (const userId of [sole, shared])
      await holdRole(userId, participant, "application_confirmed");
    await holdRole(sole, dependent, `role_assigned:${participant}`);

    const revoked = await withTransaction((client) =>
      revokeApplicationGrantedRolesMany(
        client,
        [
          { userId: sole, applicationId: first },
          { userId: shared, applicationId: first },
        ],
        null,
      ),
    );

    expect(revoked).toBe(1);
    expect(await heldRoles(sole)).toEqual([]);
    expect(await heldRoles(shared)).toEqual([participant]);
    const { rows } = await pool.query<{ entity_id: string; before: { userId: number } }>(
      `SELECT entity_id, before FROM audit_log
        WHERE entity_type = 'role' AND action = 'remove_user' ORDER BY id`,
    );
    expect(rows.map((row) => [row.entity_id, row.before.userId])).toEqual([
      [String(dependent), sole],
      [String(participant), sole],
    ]);
  });

  it("does nothing for an empty batch or manual assignments", async () => {
    const { revokeApplicationGrantedRolesMany } = await import(
      "../../src/modules/applications/internal.js"
    );
    const role = await createRole();
    const form = await createApplication();
    await grantRole(form, role);
    const user = await createUser();
    await holdRole(user, role, "manual");
    const revoked = await withTransaction(async (client) => {
      const none = await revokeApplicationGrantedRolesMany(client, [], null);
      const manual = await revokeApplicationGrantedRolesMany(
        client,
        [{ userId: user, applicationId: form }],
        null,
      );
      return none + manual;
    });
    expect(revoked).toBe(0);
    expect(await heldRoles(user)).toEqual([role]);
  });
});
