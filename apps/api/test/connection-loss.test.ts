import type pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { checkoutGateHealth, pool, withTransaction } from "../src/db/pool.js";
import { withAdmin } from "./test-database.js";

/**
 * #1817: Vitest fails the run on an unhandled `error` event, the same event that exits the API and
 * worker processes.
 */

afterAll(() => pool.end());

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function backendPid(client: pg.PoolClient): Promise<number> {
  return (await client.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
}

async function terminate(pid: number): Promise<void> {
  await withAdmin((admin) => admin.query("SELECT pg_terminate_backend($1, 5000)", [pid]));
  await wait(50);
}

async function expectPoolUsable(): Promise<void> {
  const answers = await Promise.all(
    Array.from({ length: config.dbPoolMax * 2 }, () => pool.query("SELECT 1 AS ok")),
  );
  expect(answers.every(({ rows }) => rows[0].ok === 1)).toBe(true);
  expect(checkoutGateHealth()).toMatchObject({ active: 0 });
}

describe("losing a Postgres connection (#1817)", () => {
  it("rejects the transaction with the idle-in-transaction timeout and stays up", async () => {
    await expect(
      withTransaction(async (client) => {
        await client.query("SET LOCAL idle_in_transaction_session_timeout = 100");
        await wait(400);
        await client.query("SELECT 1");
      }),
    ).rejects.toMatchObject({ code: "25P03" });
    await expectPoolUsable();
  });

  it("rejects when the connection was lost before COMMIT", async () => {
    await expect(
      withTransaction(async (client) => {
        await terminate(await backendPid(client));
        return "never committed";
      }),
    ).rejects.toMatchObject({ code: "57P01" });
    await expectPoolUsable();
  });

  it("keeps the callback's own error when ROLLBACK cannot run", async () => {
    const original = new Error("business failure");
    await expect(
      withTransaction(async (client) => {
        await terminate(await backendPid(client));
        throw original;
      }),
    ).rejects.toBe(original);
    await expectPoolUsable();
  });

  it("fails a running query and stays up", async () => {
    await expect(
      withTransaction(async (client) => {
        const pid = await backendPid(client);
        const running = client.query("SELECT pg_sleep(10)");
        await Promise.all([running, terminate(pid)]);
      }),
    ).rejects.toMatchObject({ code: "57P01" });
    await expectPoolUsable();
  });

  it("replaces a connection lost while idle", async () => {
    const client = await pool.connect();
    const pid = await backendPid(client);
    client.release();
    await terminate(pid);
    await expectPoolUsable();
  });

  it("adds no listener per checkout", async () => {
    const client = await pool.connect();
    const before = client.listenerCount("error");
    client.release();
    for (let i = 0; i < 20; i++) (await pool.connect()).release();
    const again = await pool.connect();
    expect(again.listenerCount("error")).toBe(before);
    again.release();
  });
});
