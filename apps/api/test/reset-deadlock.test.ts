import "./setup.js";
import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { pool } from "../src/db/pool.js";
import { createUser, truncateAll, useTestApp } from "./helpers.js";

useTestApp();

describe("test reset", () => {
  it("finishes when a reader still in flight deadlocks with it", async () => {
    await createUser();
    const reader = await pool.connect();
    try {
      await reader.query("BEGIN");
      await reader.query("SELECT 1 FROM users");
      const reset = truncateAll();
      await sleep(200);
      // `accounts` comes before `users` in the reset's lock order.
      await reader.query("SELECT 1 FROM accounts");
      await reader.query("COMMIT");
      await reset;
    } finally {
      reader.release();
    }
    expect((await pool.query("SELECT 1 FROM users")).rowCount).toBe(0);
  });
});
