import "./env.js";
import { describe, expect, it } from "vitest";
import { countQueries, createUser, useTestApp } from "../helpers.js";
import { assignBadge, createIntolerance, createMeal, setIntolerances } from "./fixtures.js";

/** H25, H26: query budget of one scan. */

useTestApp();

describe("activityScan query budget", () => {
  it("scans an offline replayable badge in fewer queries and stays idempotent", async () => {
    const { activityScan } = await import("../../src/modules/logistics/activities.js");
    const { pool } = await import("../../src/db/pool.js");
    const scanner = await createUser();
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
      first = await activityScan(scanner, meal, input);
    });
    expect(first?.status).toBe(200);
    expect(first?.body).toMatchObject({ registered: true, firstTime: true, timesEaten: 1 });
    expect(queries).toBeLessThanOrEqual(13);

    const replay = await activityScan(scanner, meal, input);
    expect(replay.status).toBe(200);
    expect(replay.body).toMatchObject({ firstTime: false, repeat: false, timesEaten: 1 });
    const rows = await pool.query(`SELECT count(*)::int AS n FROM activity_logs`);
    expect(rows.rows[0].n).toBe(1);
  });

  it("keeps the intolerance labels on the card", async () => {
    const { activityScan } = await import("../../src/modules/logistics/activities.js");
    const scanner = await createUser();
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "Q-2");
    const gluten = await createIntolerance(uid);
    await setIntolerances(uid, [gluten]);
    const r = await activityScan(scanner, meal, { badgeId: "Q-2", allowRepeat: false });
    expect(r.body.card.intolerances.map((i) => i.id)).toEqual([gluten]);
    const again = await activityScan(scanner, meal, { badgeId: "Q-2", allowRepeat: false });
    expect(again.status).toBe(409);
    expect(again.body.card.intolerances.map((i) => i.id)).toEqual([gluten]);
  });
});
