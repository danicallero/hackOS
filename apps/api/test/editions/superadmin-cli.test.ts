import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { assignRole, createRole, createUser, useTestApp } from "../helpers.js";
import { TEST_DATABASE_URL } from "../test-env.js";

/** H8: scripts/revoke-superadmin.mjs follows the same invariants as the HTTP role paths. */
useTestApp();

const run = promisify(execFile);
const scriptPath = (name: string) =>
  fileURLToPath(new URL(`../../scripts/${name}`, import.meta.url));
const script = scriptPath("revoke-superadmin.mjs");
const ROLE_GRAPH_LOCK = 0x484f5339;

async function runWhileRoleGraphIsLocked(command: string[], env: Record<string, string>) {
  const holder = await pool.connect();
  let childSettled: Promise<unknown> | undefined;
  try {
    await holder.query("BEGIN");
    await holder.query("SELECT pg_advisory_xact_lock($1)", [ROLE_GRAPH_LOCK]);
    const { rows } = await holder.query("SELECT pg_backend_pid() AS pid");
    const child = run(command[0] as string, command.slice(1), {
      env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL, ...env },
      timeout: 12_000,
    });
    childSettled = Promise.allSettled([child]);
    await expect
      .poll(
        async () => {
          const waiting = await pool.query(
            "SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))",
            [rows[0].pid],
          );
          return waiting.rowCount;
        },
        { timeout: 5000 },
      )
      .toBe(1);
    await holder.query("COMMIT");
    return await child;
  } finally {
    try {
      await holder.query("ROLLBACK");
    } finally {
      holder.release();
      await childSettled;
    }
  }
}

describe("superadmin CLIs (H8, H28)", () => {
  it("revoke waits for the role graph lock and queues the voided wallet passes", async () => {
    const { config } = await import("../../src/config.js");
    const { getQueue } = await import("../../src/lib/queues.js");
    const queue = getQueue("logistics.wallet-sync");
    await queue.obliterate({ force: true });
    const roleId = await createRole([CAPABILITIES.ADMIN_ALL], {
      name: "system:superadmin",
      isProtected: true,
    });
    const target = await createUser({ email: "target@test.local" });
    await assignRole(target, roleId);
    await assignRole(await createUser(), roleId);
    const pass = await pool.query<{ id: number }>(
      `INSERT INTO wallet_passes (user_id, purpose, platform, serial_number, authentication_token)
       VALUES ($1, 'ticket', 'apple', 'serial-1', 'token') RETURNING id`,
      [target],
    );

    await runWhileRoleGraphIsLocked(["node", script, "--email", "target@test.local"], {
      VALKEY_URL: config.VALKEY_URL,
    });

    const jobs = await queue.getJobs(["waiting"]);
    expect(jobs.map((job) => job.data)).toEqual([
      { passIds: [pass.rows[0]?.id], action: "invalidate" },
    ]);
  });

  it("grant waits for the role graph lock before checking and granting", async () => {
    const user = await createUser({ email: "grantee@test.local" });

    await runWhileRoleGraphIsLocked(
      ["node", scriptPath("grant-superadmin.mjs"), "--email", "grantee@test.local"],
      {},
    );

    const held = await pool.query(
      `SELECT 1 FROM user_effective_capabilities WHERE user_id = $1 AND capability = '*'`,
      [user],
    );
    expect(held.rowCount).toBe(1);
  });

  it("grant refuses when a superadmin exists and leaves the roles untouched", async () => {
    await assignRole(await createUser(), await createRole([CAPABILITIES.ADMIN_ALL]));
    const user = await createUser({ email: "second@test.local" });

    await expect(
      run("node", [scriptPath("grant-superadmin.mjs"), "--email", "second@test.local"], {
        env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
      }),
    ).rejects.toMatchObject({ stderr: expect.stringContaining("A superadmin already exists") });

    const held = await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1`, [user]);
    expect(held.rowCount).toBe(0);
  });

  it("create waits for the role graph lock before granting an existing account", async () => {
    const user = await createUser({ email: "creator@test.local" });

    await runWhileRoleGraphIsLocked(
      [
        "node",
        "--import",
        "tsx",
        scriptPath("create-superadmin.ts"),
        "--email",
        "creator@test.local",
      ],
      {},
    );

    const held = await pool.query(
      `SELECT 1 FROM user_effective_capabilities WHERE user_id = $1 AND capability = '*'`,
      [user],
    );
    expect(held.rowCount).toBe(1);
  }, 60_000);
});
