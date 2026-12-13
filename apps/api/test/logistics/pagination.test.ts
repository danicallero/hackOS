import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import {
  asUser,
  buildTestApp,
  createUser,
  createUserWithCapabilities,
  truncateAll,
} from "../helpers.js";
import { assignBadge } from "./fixtures.js";

let app: App;
let staff: number;
const PEOPLE = 7;

beforeEach(async () => {
  await truncateAll();
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
  staff = await createUserWithCapabilities([
    CAPABILITIES.ACCREDIT_SCAN,
    CAPABILITIES.PRESENCE_SCAN,
  ]);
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

async function get(url: string) {
  const res = await app.inject({ method: "GET", url, headers: asUser(staff) });
  expect(res.statusCode).toBe(200);
  return res.json();
}

async function seedPeople() {
  const { pool } = await import("../../src/db/pool.js");
  const ids: number[] = [];
  for (let i = 0; i < PEOPLE; i++) {
    const id = await createUser({ name: `Person${i}`, email: `person${i}@pag.test` });
    await pool.query(`UPDATE users SET surname = $2 WHERE id = $1`, [id, i % 2 ? "Beta" : "Alpha"]);
    ids.push(id);
  }
  return ids;
}

describe("GET /api/logistics/people pagination", () => {
  it("returns the whole roster without limit, with no total and no cap", async () => {
    await seedPeople();
    const body = await get("/api/logistics/people");
    expect(body.total).toBeUndefined();
    expect(body.items).toHaveLength(PEOPLE + 1);
  });

  it("pages without overlap, covers everything and matches the unpaged order", async () => {
    await seedPeople();
    const all = (await get("/api/logistics/people")).items.map((p: { userId: number }) => p.userId);
    const seen: number[] = [];
    for (let offset = 0; offset < all.length; offset += 3) {
      const page = await get(`/api/logistics/people?limit=3&offset=${offset}`);
      expect(page.total).toBe(all.length);
      seen.push(...page.items.map((p: { userId: number }) => p.userId));
    }
    expect(seen).toEqual(all);
  });

  it("filters by q across name, email and badge with a matching total", async () => {
    const ids = await seedPeople();
    await assignBadge(ids[2] as number, "PAG-BADGE-2");
    const byName = await get("/api/logistics/people?q=person3&limit=10");
    expect(byName.total).toBe(1);
    expect(byName.items[0].userId).toBe(ids[3]);
    const byBadge = await get("/api/logistics/people?q=pag-badge&limit=10");
    expect(byBadge.items.map((p: { userId: number }) => p.userId)).toEqual([ids[2]]);
    const paged = await get("/api/logistics/people?q=pag.test&limit=2&offset=2");
    expect(paged.total).toBe(PEOPLE);
    expect(paged.items).toHaveLength(2);
    const unpaged = await get("/api/logistics/people?q=person3");
    expect(unpaged.items).toHaveLength(1);
  });

  it("rejects an out-of-range limit", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/logistics/people?limit=201",
      headers: asUser(staff),
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("presence lists pagination", () => {
  async function seedSessions() {
    const { pool } = await import("../../src/db/pool.js");
    const ids = await seedPeople();
    for (const [i, id] of ids.entries()) {
      await pool.query(
        `INSERT INTO time_logs (user_id, kind, scanned_at) VALUES ($1, 'in', now() - ($2 || ' minutes')::interval)`,
        [id, String(10 + i)],
      );
    }
    return ids;
  }

  it("keeps /api/presence/open unpaged as { items } and pages with total", async () => {
    await seedSessions();
    const unpaged = await get("/api/presence/open");
    expect(unpaged.total).toBeUndefined();
    expect(unpaged.items).toHaveLength(PEOPLE);
    const seen: number[] = [];
    for (let offset = 0; offset < PEOPLE; offset += 3) {
      const page = await get(`/api/presence/open?limit=3&offset=${offset}`);
      expect(page.total).toBe(PEOPLE);
      seen.push(...page.items.map((s: { userId: number }) => s.userId));
    }
    expect(seen).toEqual(unpaged.items.map((s: { userId: number }) => s.userId));
  });

  it("keeps /api/presence/hours a bare array unpaged and pages as { items, total }", async () => {
    await seedSessions();
    const unpaged = await get("/api/presence/hours");
    expect(Array.isArray(unpaged)).toBe(true);
    expect(unpaged).toHaveLength(PEOPLE);
    const seen: number[] = [];
    for (let offset = 0; offset < PEOPLE; offset += 4) {
      const page = await get(`/api/presence/hours?limit=4&offset=${offset}`);
      expect(page.total).toBe(PEOPLE);
      seen.push(...page.items.map((h: { userId: number }) => h.userId));
    }
    expect(seen).toEqual(unpaged.map((h: { userId: number }) => h.userId));
  });
});

describe("GET /api/logistics/scan-log pagination", () => {
  it("reports the staff member's total with every page", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const ids = await seedPeople();
    for (const id of ids) {
      await pool.query(
        `INSERT INTO time_logs (user_id, kind, scanned_at, scanned_by) VALUES ($1, 'in', now(), $2)`,
        [id, staff],
      );
    }
    const seen: number[] = [];
    for (let offset = 0; offset < PEOPLE; offset += 3) {
      const page = await get(`/api/logistics/scan-log?limit=3&offset=${offset}`);
      expect(page.total).toBe(PEOPLE);
      seen.push(...page.items.map((e: { id: number }) => e.id));
    }
    expect(new Set(seen).size).toBe(PEOPLE);
  });
});
