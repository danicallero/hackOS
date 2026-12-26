import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";
import { createApplication, createResponse } from "./fixtures.js";

/** H8, H11: deleting a form keeps the roles it granted, and the form says who that is. */

const getApp = useTestApp();

async function grantingForm(...roleIds: number[]) {
  const id = await createApplication();
  await pool.query(`DELETE FROM application_grants_roles WHERE application_id = $1`, [id]);
  for (const roleId of roleIds)
    await pool.query(
      `INSERT INTO application_grants_roles (application_id, role_id) VALUES ($1, $2)`,
      [id, roleId],
    );
  return id;
}

async function applicant(form: number, status: string, roleId?: number, source?: string) {
  const userId = await createUser();
  await createResponse(userId, form, { status });
  if (roleId !== undefined)
    await pool.query(`INSERT INTO user_roles (user_id, role_id, source) VALUES ($1, $2, $3)`, [
      userId,
      roleId,
      source ?? "application_confirmed",
    ]);
  return userId;
}

async function keptRoles(form: number, manager: number) {
  const res = await (await getApp()).inject({
    url: `/api/applications/${form}`,
    headers: asUser(manager),
  });
  expect(res.statusCode).toBe(200);
  return res.json().roles_kept_on_delete;
}

const holds = async (userId: number, roleId: number) =>
  (
    await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
      userId,
      roleId,
    ])
  ).rows.length === 1;

describe("roles granted by a deleted form (#2036)", () => {
  it("counts the people who keep each role, and deleting the form leaves it with them", async () => {
    await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const role = await createRole();
    const form = await grantingForm(role);
    const people = [
      await applicant(form, "confirmed", role),
      await applicant(form, "confirmed", role),
      // Returned for editing with auto-accept: the role stays while they edit.
      await applicant(form, "draft", role),
    ];
    await applicant(form, "review");
    await applicant(form, "confirmed", role, "manual");
    const synthetic = await applicant(form, "confirmed", role);
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [synthetic]);

    expect(await keptRoles(form, manager)).toEqual([
      { id: role, name: expect.any(String), people: 3 },
    ]);

    const deleted = await (await getApp()).inject({
      method: "DELETE",
      url: `/api/applications/${form}`,
      headers: asUser(manager),
    });
    expect(deleted.statusCode).toBe(204);
    for (const person of people) expect(await holds(person, role)).toBe(true);
  });

  it("is empty when nobody got a role from the form", async () => {
    await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const role = await createRole();
    const form = await grantingForm(role);
    await applicant(form, "review");
    expect(await keptRoles(form, manager)).toEqual([]);
  });

  it("still counts a role the form no longer grants, but not one that came from another form", async () => {
    await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const [former, foreign] = [await createRole(), await createRole()];
    const form = await grantingForm();
    const other = await grantingForm(foreign);
    await applicant(form, "confirmed", former);
    const both = await applicant(form, "confirmed", foreign);
    await createResponse(both, other, { status: "confirmed" });
    expect(await keptRoles(form, manager)).toEqual([
      { id: former, name: expect.any(String), people: 1 },
    ]);
  });
});
