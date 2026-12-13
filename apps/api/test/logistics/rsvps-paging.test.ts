import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import {
  asUser,
  buildTestApp,
  createUser,
  createUserWithCapabilities,
  grantAttendeeRole,
  truncateAll,
} from "../helpers.js";
import { seedEventConfig } from "../rsvp-helpers.js";

let app: App;

async function db() {
  return (await import("../../src/db/pool.js")).pool;
}

beforeEach(async () => {
  await truncateAll();
  await seedEventConfig(await db());
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
  app ??= await buildTestApp();
});

afterAll(async () => {
  await app?.close();
});

async function mentors(count: number): Promise<number[]> {
  const ids: number[] = [];
  for (let i = 0; i < count; i++) {
    const id = await createUser();
    await grantAttendeeRole(id, "mentor");
    ids.push(id);
  }
  return ids;
}

async function askedMeal(): Promise<number> {
  const pool = await db();
  const { rows: schedule } = await pool.query(
    `INSERT INTO schedule (title, starts_at, ends_at, visibility, audiences)
     VALUES ('Item', now() + interval '72 hours', now() + interval '73 hours', 'shown', '{}') RETURNING id`,
  );
  const { rows } = await pool.query(
    `INSERT INTO activities (name, category, schedule_id) VALUES ('Item', 'meal', $1) RETURNING id`,
    [schedule[0].id],
  );
  await pool.query(
    `INSERT INTO activity_rsvp_settings (activity_id, event_key, enabled, kinds)
     SELECT $1, event_key, true, ARRAY['mentor']::text[] FROM event_config WHERE id = 1`,
    [rows[0].id],
  );
  return rows[0].id;
}

describe("RSVP people list opt-in paging (H8)", () => {
  it("returns the unpaged shape, then complete non-overlapping pages with total", async () => {
    const stats = await createUserWithCapabilities([CAPABILITIES.LOGISTICS_STATS]);
    await mentors(7);
    const meal = await askedMeal();
    const get = (query = "") =>
      app.inject({
        method: "GET",
        url: `/api/logistics/rsvps/${meal}/people${query}`,
        headers: asUser(stats),
      });
    const unpaged = await get();
    expect(unpaged.statusCode, unpaged.body).toBe(200);
    expect(Object.keys(unpaged.json())).toEqual(["people"]);
    const everyone = unpaged.json().people.map((p: { userId: number }) => p.userId);
    expect(everyone).toHaveLength(7);

    const seen: number[] = [];
    for (const offset of [0, 3, 6]) {
      const page = await get(`?limit=3&offset=${offset}`);
      expect(page.json().total).toBe(7);
      seen.push(...page.json().people.map((p: { userId: number }) => p.userId));
    }
    expect(seen).toEqual(everyone);
    expect((await get("?limit=201")).statusCode).toBe(400);
  });
});

describe("dietary overview opt-in paging (H8)", () => {
  it("pages only the entries and keeps the totals whole", async () => {
    const exporter = await createUserWithCapabilities([CAPABILITIES.MEAL_PLANS_EXPORT]);
    const ids = await mentors(5);
    await mentors(2);
    const pool = await db();
    await pool.query(`UPDATE users SET food_intolerance_notes = 'note' WHERE id = ANY($1)`, [ids]);
    const get = (query = "") =>
      app.inject({
        method: "GET",
        url: `/api/logistics/dietary${query}`,
        headers: asUser(exporter),
      });
    const unpaged = (await get()).json();
    expect(unpaged).not.toHaveProperty("total");
    expect(unpaged.entries).toHaveLength(5);

    const seen: number[] = [];
    for (const offset of [0, 2, 4]) {
      const page = (await get(`?limit=2&offset=${offset}`)).json();
      expect(page).toMatchObject({ total: 5, people: 8, withNotes: 5 });
      seen.push(...page.entries.map((e: { userId: number }) => e.userId));
    }
    expect(seen).toEqual(unpaged.entries.map((e: { userId: number }) => e.userId));
  });
});
