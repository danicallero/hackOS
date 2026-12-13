import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  buildTestApp,
  createUser,
  createUserWithCapabilities,
  truncateAll,
} from "../helpers.js";

let app: App;
let moderator: number;
let ids: number[];

beforeEach(async () => {
  await truncateAll();
  app ??= await buildTestApp();
  moderator = await createUserWithCapabilities([CAPABILITIES.USERS_WRITE]);
  const reporter = await createUser();
  ids = [];
  for (let i = 0; i < 7; i++) {
    const target = await createUser();
    const { rows } = await pool.query(
      `INSERT INTO content_reports (reporter_id, target_user_id, reason, status, created_at, resolved_at)
       VALUES ($1, $2, 'spam', $3, '2026-01-01T00:00:00Z',
               CASE WHEN $3 = 'open' THEN NULL ELSE now() END) RETURNING id`,
      [reporter, target, i < 2 ? "dismissed" : "open"],
    );
    ids.push(rows[0].id);
  }
});

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

const get = (query: string) =>
  app.inject({ method: "GET", url: `/api/content-reports${query}`, headers: asUser(moderator) });

describe("GET /api/content-reports opt-in paging (H18)", () => {
  it("keeps the unpaged shape", async () => {
    const res = await get("?status=all");
    expect(res.statusCode, res.body).toBe(200);
    expect(Object.keys(res.json())).toEqual(["items"]);
    expect(res.json().items).toHaveLength(7);
  });

  it("pages the whole inbox in a stable order with the total", async () => {
    const everything = (await get("?status=all")).json().items.map((r: { id: number }) => r.id);
    const seen: number[] = [];
    for (const offset of [0, 3, 6]) {
      const page = await get(`?status=all&limit=3&offset=${offset}`);
      expect(page.json().total).toBe(7);
      seen.push(...page.json().items.map((r: { id: number }) => r.id));
    }
    expect(seen).toEqual(everything);
  });

  it("applies the status filter before paging", async () => {
    const page = await get("?status=open&limit=2&offset=4");
    expect(page.json().total).toBe(5);
    expect(page.json().items).toHaveLength(1);
    expect((await get("?limit=201")).statusCode).toBe(400);
  });
});
