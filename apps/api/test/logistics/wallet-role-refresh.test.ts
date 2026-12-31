import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  assignRole,
  asUser,
  attendeeRoleId,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";
import { issueTicket } from "./fixtures.js";

/** H8, H28 */

const getApp = useTestApp();

async function passOf(userId: number) {
  const { ensurePassRecord } = await import("../../src/modules/wallet/wallet-passes.js");
  return ensurePassRecord(userId, "ticket", "apple");
}

async function refresh(): Promise<number> {
  const { refreshPassesWithOldRole } = await import(
    "../../src/modules/wallet/wallet-role-refresh.js"
  );
  return refreshPassesWithOldRole();
}

const read = async (passId: number) =>
  (
    await pool.query<{ role_name: string | null; update_tag: string }>(
      "SELECT role_name, update_tag FROM wallet_passes WHERE id = $1",
      [passId],
    )
  ).rows[0] as { role_name: string | null; update_tag: string };

async function queuedPassIds(): Promise<number[][]> {
  const { getQueue } = await import("../../src/lib/queues.js");
  const jobs = await getQueue("logistics.wallet-sync").getJobs(["waiting"]);
  return jobs.filter((job) => job.data.action === "refresh").map((job) => job.data.passIds);
}

async function holder() {
  await getApp();
  const { getQueue } = await import("../../src/lib/queues.js");
  await getQueue("logistics.wallet-sync").drain();
  const userId = await createUser();
  const roleId = await attendeeRoleId("participant");
  await pool.query("UPDATE roles SET position = 10 WHERE id = $1", [roleId]);
  await assignRole(userId, roleId);
  await issueTicket(userId, `ticket-role-${userId}`);
  return { userId, roleId, pass: await passOf(userId) };
}

describe("passes follow the role of their holder", () => {
  it("refreshes only the pass whose holder got a higher visible role, once", async () => {
    const app = await getApp();
    const { userId, roleId, pass } = await holder();
    const other = await createUser();
    await assignRole(other, roleId);
    await issueTicket(other, "ticket-role-other");
    const otherPass = await passOf(other);
    expect(await refresh()).toBe(0);

    const mentor = await attendeeRoleId("mentor");
    await pool.query("UPDATE roles SET position = 20 WHERE id = $1", [mentor]);
    const manager = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const assigned = await app.inject({
      method: "POST",
      url: `/api/roles/${mentor}/users/${userId}`,
      headers: asUser(manager),
    });
    expect(assigned.statusCode, assigned.body).toBe(200);

    const before = await read(pass.id);
    expect(await refresh()).toBe(1);
    const after = await read(pass.id);
    expect(after.role_name).toBe("Mentor");
    expect(Number(after.update_tag)).toBeGreaterThan(Number(before.update_tag));
    expect((await read(otherPass.id)).update_tag).toBe(otherPass.update_tag);
    expect(await queuedPassIds()).toEqual([[pass.id]]);
    expect(await refresh()).toBe(0);
  });

  it("follows a renamed role and one that stops being visible", async () => {
    const { roleId, pass } = await holder();
    await pool.query("UPDATE roles SET name = 'Participante' WHERE id = $1", [roleId]);
    expect(await refresh()).toBe(1);
    expect((await read(pass.id)).role_name).toBe("Participante");
    await pool.query("UPDATE roles SET is_visible = false WHERE id = $1", [roleId]);
    expect(await refresh()).toBe(1);
    expect((await read(pass.id)).role_name).toBe("");
    expect(await refresh()).toBe(0);
  });

  it("refreshes once a pass from before the column, and never a voided one", async () => {
    const { pass } = await holder();
    await pool.query("UPDATE wallet_passes SET role_name = NULL WHERE id = $1", [pass.id]);
    expect(await refresh()).toBe(1);
    expect(await refresh()).toBe(0);
    await pool.query("UPDATE wallet_passes SET role_name = NULL, status = 'voided' WHERE id = $1", [
      pass.id,
    ]);
    expect(await refresh()).toBe(0);
  });
});
