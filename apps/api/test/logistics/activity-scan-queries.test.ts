import "./env.js";
import pg from "pg";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createUser, truncateAll } from "../helpers.js";
import { assignBadge, createIntolerance, createMeal, setIntolerances } from "./fixtures.js";

/**
 * Query budget of one activity scan (H25, H26): the person card comes from the
 * row already locked for the scan and the replay/count checks share one read.
 */

beforeEach(async () => {
  await truncateAll();
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
});

afterAll(async () => {
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  const { pool } = await import("../../src/db/pool.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function countQueries(work: () => Promise<unknown>): Promise<number> {
  const spy = vi.spyOn(pg.Client.prototype, "query");
  try {
    await work();
    return spy.mock.calls.length;
  } finally {
    spy.mockRestore();
  }
}

describe("activityScan query budget", () => {
  it("scans an offline replayable badge in fewer queries and stays idempotent", async () => {
    const { activityScan } = await import("../../src/modules/logistics/activities.js");
    const { pool } = await import("../../src/db/pool.js");
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "Q-1");
    const input = {
      badgeId: "Q-1",
      allowRepeat: false,
      sourceDeviceId: "dev",
      sourceScanId: "s-1",
    };

    let first: Awaited<ReturnType<typeof activityScan>> | undefined;
    const queries = await countQueries(async () => {
      first = await activityScan(null, meal, input);
    });
    expect(first?.status).toBe(200);
    expect(first?.body).toMatchObject({ registered: true, firstTime: true, timesEaten: 1 });
    expect(queries).toBeLessThanOrEqual(12);

    const replay = await activityScan(null, meal, input);
    expect(replay.status).toBe(200);
    expect(replay.body).toMatchObject({ firstTime: false, repeat: false, timesEaten: 1 });
    const rows = await pool.query(`SELECT count(*)::int AS n FROM activity_logs`);
    expect(rows.rows[0].n).toBe(1);
  });

  it("keeps the intolerance labels on the card", async () => {
    const { activityScan } = await import("../../src/modules/logistics/activities.js");
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "Q-2");
    const gluten = await createIntolerance(uid);
    await setIntolerances(uid, [gluten]);
    const r = await activityScan(null, meal, { badgeId: "Q-2", allowRepeat: false });
    expect(r.body.card.intolerances.map((i) => i.id)).toEqual([gluten]);
    const again = await activityScan(null, meal, { badgeId: "Q-2", allowRepeat: false });
    expect(again.status).toBe(409);
    expect(again.body.card.intolerances.map((i) => i.id)).toEqual([gluten]);
  });
});
