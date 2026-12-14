import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { createSponsor } from "../challenges/fixtures.js";
import {
  asUser,
  buildTestApp,
  createUser,
  createUserWithCapabilities,
  truncateAll,
} from "../helpers.js";
import { assignBadge, createActivity, createMeal } from "./fixtures.js";

let app: App;
let scanner: number;
let statsStaff: number;

beforeEach(async () => {
  await truncateAll();
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
  scanner = await createUserWithCapabilities([CAPABILITIES.ACTIVITY_SCAN]);
  statsStaff = await createUserWithCapabilities([CAPABILITIES.LOGISTICS_STATS]);
  app ??= await buildTestApp();
});

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  const { pool } = await import("../../src/db/pool.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

describe("H27 logistics stats", () => {
  it("counts submitted projects per chosen challenge, leaving mandatory ones out", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const sponsor = await createSponsor(statsStaff);
    const challenge = async (title: string, mandatory: boolean) =>
      (
        await pool.query<{ id: number }>(
          `INSERT INTO challenges (author, title, visibility, mandatory)
           VALUES ($1, $2, 'visible', $3) RETURNING id`,
          [sponsor, title, mandatory],
        )
      ).rows[0]?.id;
    const project = async (name: string, status: string, ids: Array<number | undefined>) => {
      const repo = await pool.query<{ id: number }>(
        `INSERT INTO repos (name, submission_status) VALUES ($1, $2) RETURNING id`,
        [name, status],
      );
      for (const id of ids) {
        await pool.query(`INSERT INTO project_challenges (repo_id, challenge_id) VALUES ($1, $2)`, [
          repo.rows[0]?.id,
          id,
        ]);
      }
    };
    const general = await challenge("General", true);
    const ai = await challenge("AI", false);
    const web = await challenge("Web", false);
    await project("One", "submitted", [general, ai, web]);
    await project("Two", "submitted", [general, ai]);
    await project("Draft", "draft", [ai]);

    const res = await app.inject({
      method: "GET",
      url: "/api/logistics/stats",
      headers: asUser(statsStaff),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().projects).toMatchObject({
      total: 2,
      challenges: [
        { challengeId: ai, title: "AI", projects: 2 },
        { challengeId: web, title: "Web", projects: 1 },
      ],
    });
    expect(res.json().attendanceByRole).toEqual(expect.any(Array));
  });

  it("reports accredited count, meal served/repeats, and activity attendance", async () => {
    const meal = await createMeal("Lunch");
    const workshop = await createActivity({ requiresScan: true, name: "Talk" });

    const a = await createUser();
    await assignBadge(a, "S-A");
    const b = await createUser();
    await assignBadge(b, "S-B");
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `INSERT INTO check_in_logs (user_id, badge_id) VALUES ($1, 'S-A'), ($2, 'S-B')`,
      [a, b],
    );

    // a eats twice (one repeat), b once
    await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "S-A" },
    });
    await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "S-A", allowRepeat: true },
    });
    await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "S-B" },
    });
    // a attends the workshop
    await app.inject({
      method: "POST",
      url: `/api/activities/${workshop}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "S-A" },
    });

    const res = await app.inject({
      method: "GET",
      url: "/api/logistics/stats",
      headers: asUser(statsStaff),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.accreditedCount).toBe(2);

    const lunch = body.meals.find((m: { name: string }) => m.name === "Lunch");
    expect(lunch.served).toBe(3);
    expect(lunch.distinctPeople).toBe(2);
    expect(lunch.repeats).toBe(1);
    expect(lunch.presentAttendees).toBe(2);

    const talk = body.activities.find((x: { name: string }) => x.name === "Talk");
    expect(talk.scans).toBe(1);
    expect(talk.attendees).toBe(1);
    expect(talk.presentAttendees).toBe(1);

    // H27: hourly flow totals match the scans and accreditations above.
    const sum = (rows: Array<{ n: number }>) => rows.reduce((total, row) => total + row.n, 0);
    expect(sum(body.hourly.accreditations)).toBe(2);
    expect(sum(body.hourly.meals)).toBe(3);
    expect(sum(body.hourly.activities)).toBe(1);

    // H24/H27: leaving the venue changes coverage, not historical servings.
    await pool.query(
      `INSERT INTO time_logs (user_id, kind, scanned_at) VALUES ($1, 'out', NOW())`,
      [a],
    );
    const afterExit = await app.inject({
      method: "GET",
      url: "/api/logistics/stats",
      headers: asUser(statsStaff),
    });
    const after = afterExit.json();
    expect(after.currentlyPresent).toBe(1);
    expect(after.meals[0]).toMatchObject({
      served: 3,
      distinctPeople: 2,
      repeats: 1,
      presentAttendees: 1,
    });
    expect(after.activities[0]).toMatchObject({ attendees: 1, presentAttendees: 0 });
  });

  it("excludes anonymized profiles from accredited counts (H54)", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const a = await createUser();
    await assignBadge(a, "S-ANON");
    await pool.query(`INSERT INTO check_in_logs (user_id, badge_id) VALUES ($1, 'S-ANON')`, [a]);
    const b = await createUser();
    await assignBadge(b, "S-KEPT");

    const admin = await createUserWithCapabilities(["*"]);
    const anon = await app.inject({
      method: "POST",
      url: `/api/users/${a}/anonymize`,
      headers: asUser(admin),
    });
    expect(anon.statusCode).toBe(200);

    const res = await app.inject({
      method: "GET",
      url: "/api/logistics/stats",
      headers: asUser(statsStaff),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().accreditedCount).toBe(1);

    const byRole = await app.inject({
      method: "GET",
      url: "/api/accreditation/stats",
      headers: asUser(admin),
    });
    expect(byRole.statusCode).toBe(200);
    const total = (byRole.json().byRole as Array<{ count: number }>).reduce(
      (sum, r) => sum + r.count,
      0,
    );
    expect(total).toBe(1);
  });

  it("requires LOGISTICS_STATS", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/logistics/stats",
      headers: asUser(scanner),
    });
    expect(res.statusCode).toBe(403);
  });
});
