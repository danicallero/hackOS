import "./env.js";
import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { truncateAll } from "../helpers.js";

/** #966: 0610 moves queue to second only while organizers still have the seeded order. */

const migration = readFileSync(
  new URL("../../db/migrations/0610_live_activity_queue_second.sql", import.meta.url),
  "utf8",
);

async function seed(order: string[]) {
  const { pool } = await import("../../src/db/pool.js");
  await pool.query("DELETE FROM live_activity_kind_settings");
  for (const [priority, kind] of order.entries()) {
    await pool.query(
      "INSERT INTO live_activity_kind_settings (kind, enabled, priority) VALUES ($1, true, $2)",
      [kind, priority],
    );
  }
  return pool;
}

async function kindsByPriority() {
  const { pool } = await import("../../src/db/pool.js");
  const { rows } = await pool.query<{ kind: string }>(
    "SELECT kind FROM live_activity_kind_settings ORDER BY priority",
  );
  return rows.map((row) => row.kind);
}

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  const { pool } = await import("../../src/db/pool.js");
  await pool.end();
});

describe("0610_live_activity_queue_second", () => {
  it("moves queue to second when the order is still the original seed", async () => {
    const pool = await seed([
      "activity",
      "attendee_activity",
      "queue",
      "accreditation",
      "deadline",
    ]);
    await pool.query(migration);
    expect(await kindsByPriority()).toEqual([
      "activity",
      "queue",
      "attendee_activity",
      "accreditation",
      "deadline",
    ]);
  });

  it("leaves an order organizers already customized", async () => {
    const custom = ["deadline", "activity", "attendee_activity", "queue", "accreditation"];
    const pool = await seed(custom);
    await pool.query(migration);
    expect(await kindsByPriority()).toEqual(custom);
  });
});
