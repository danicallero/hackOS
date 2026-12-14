import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { createApplication } from "../applications/fixtures.js";
import {
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";

/** Per-role statistics panel overrides (H27, H8, H53). */

const getApp = useTestApp();

async function managerOver(targetPosition: number) {
  const manager = await createUserWithCapabilities([CAPABILITIES.STATISTICS_MANAGE]);
  const target = await createRole([], { name: "Limited statistics" });
  await pool.query(
    `UPDATE roles SET position = 3000
      WHERE id = (SELECT role_id FROM user_roles WHERE user_id = $1 LIMIT 1)`,
    [manager],
  );
  await pool.query(`UPDATE roles SET position = $2 WHERE id = $1`, [target, targetPosition]);
  return { manager, target };
}

const put = async (userId: number, payload: Record<string, unknown>) =>
  (await getApp()).inject({
    method: "PUT",
    url: "/api/statistics/access",
    headers: asUser(userId),
    payload,
  });

describe("statistics scope access overrides", () => {
  it("sets and then replaces a panel override, auditing the previous state", async () => {
    const { manager, target } = await managerOver(1000);
    const appId = await createApplication();
    const body = { scope_key: `application:${appId}`, panel_key: "overview", role_id: target };

    expect((await put(manager, { ...body, state: "deny" })).statusCode).toBe(200);
    expect((await put(manager, { ...body, state: "allow" })).statusCode).toBe(200);

    const { rows } = await pool.query(
      `SELECT state FROM statistics_scope_panel_role_access WHERE role_id = $1`,
      [target],
    );
    expect(rows).toEqual([{ state: "allow" }]);
    const audit = await pool.query(
      `SELECT before FROM audit_log WHERE action = 'access_changed' ORDER BY id`,
    );
    expect(audit.rows.map((row) => row.before)).toEqual([null, { state: "deny" }]);

    const listing = await (await getApp()).inject({
      method: "GET",
      url: "/api/statistics/access",
      headers: asUser(manager),
    });
    expect(listing.statusCode).toBe(200);
    expect(listing.json().access).toEqual([
      { scope_key: `application:${appId}`, panel_key: "overview", role_id: target, state: "allow" },
    ]);
  });

  it("requires statistics:manage to list or change overrides", async () => {
    const { target } = await managerOver(1000);
    const appId = await createApplication();
    const outsider = await createUser();
    const res = await put(outsider, {
      scope_key: `application:${appId}`,
      panel_key: "overview",
      role_id: target,
      state: "deny",
    });
    expect(res.statusCode).toBe(403);
    const listing = await (await getApp()).inject({
      method: "GET",
      url: "/api/statistics/access",
      headers: asUser(outsider),
    });
    expect(listing.statusCode).toBe(403);
  });

  it("refuses a role at or above the manager's position without writing", async () => {
    const { manager, target } = await managerOver(4000);
    const appId = await createApplication();
    const res = await put(manager, {
      scope_key: `application:${appId}`,
      panel_key: "overview",
      role_id: target,
      state: "deny",
    });
    expect(res.statusCode).toBe(403);
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM statistics_scope_panel_role_access`,
    );
    expect(rows[0].n).toBe(0);
  });

  it("refuses panels and scopes that are not configurable", async () => {
    const { manager, target } = await managerOver(1000);
    const appId = await createApplication();
    const unknownPanel = await put(manager, {
      scope_key: `application:${appId}`,
      panel_key: "no-such-panel",
      role_id: target,
      state: "deny",
    });
    const missingApplication = await put(manager, {
      scope_key: "application:999999",
      panel_key: "overview",
      role_id: target,
      state: "deny",
    });
    const rolePanelOnApplicationOnlyPanel = await put(manager, {
      scope_key: `role:${target}`,
      panel_key: "overview",
      role_id: target,
      state: "deny",
    });
    expect(unknownPanel.statusCode).toBe(403);
    expect(missingApplication.statusCode).toBeGreaterThanOrEqual(400);
    expect(rolePanelOnApplicationOnlyPanel.statusCode).toBe(403);
  });
});
