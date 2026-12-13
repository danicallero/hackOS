import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, buildTestApp, createUserWithCapabilities } from "../helpers.js";
import { resetNotificationsState } from "./notif-helpers.js";

let app: App;
let admin: number;

beforeAll(async () => {
  app = await buildTestApp();
});
beforeEach(async () => {
  await resetNotificationsState();
  admin = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
});
afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

const list = (query = "") =>
  app.inject({ method: "GET", url: `/api/announcements${query}`, headers: asUser(admin) });

describe("GET /api/announcements opt-in paging (H50)", () => {
  it("keeps the unpaged shape and pages without gaps or overlap", async () => {
    // Identical created_at forces the id tiebreaker to decide the order.
    for (let i = 0; i < 7; i++) {
      await pool.query(
        `INSERT INTO announcements (title, body, author_id, created_at)
         VALUES ($1, 'b', $2, '2026-01-01T00:00:00Z')`,
        [`Notice ${i}`, admin],
      );
    }
    const unpaged = await list();
    expect(unpaged.statusCode, unpaged.body).toBe(200);
    expect(Object.keys(unpaged.json())).toEqual(["items"]);
    const everyId = unpaged.json().items.map((a: { id: number }) => a.id);
    expect(everyId).toHaveLength(7);

    const seen: number[] = [];
    for (const offset of [0, 3, 6]) {
      const page = await list(`?limit=3&offset=${offset}`);
      expect(page.json().total).toBe(7);
      seen.push(...page.json().items.map((a: { id: number }) => a.id));
    }
    expect(seen).toEqual(everyId);
    expect((await list("?limit=201")).statusCode).toBe(400);
  });
});
