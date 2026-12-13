import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, buildTestApp, createUserWithCapabilities, truncateAll } from "../helpers.js";
import { createRepoWithTeam } from "../queue/fixtures.js";

let app: App;
let reader: number;
beforeEach(async () => {
  await truncateAll();
  app ??= await buildTestApp();
  reader = await createUserWithCapabilities([CAPABILITIES.PROJECTS_READ]);
});
afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});
const get = (url: string) => app.inject({ method: "GET", url, headers: asUser(reader) });

async function seed(count: number) {
  const ids: number[] = [];
  for (let i = 0; i < count; i++) {
    ids.push((await createRepoWithTeam(undefined, `Paged ${String(i).padStart(2, "0")}`)).repoId);
  }
  return ids;
}

describe("GET /api/repos opt-in paging (H18, H46)", () => {
  it("keeps the unpaged shape without total", async () => {
    const ids = await seed(5);
    const res = await get("/api/repos");
    expect(res.statusCode, res.body).toBe(200);
    expect(Object.keys(res.json())).toEqual(["repos"]);
    expect(res.json().repos.map((r: { id: number }) => r.id)).toEqual(ids);
  });

  it("pages are complete, ordered and do not overlap", async () => {
    const ids = await seed(7);
    const seen: number[] = [];
    for (let offset = 0; offset < 7; offset += 3) {
      const res = await get(`/api/repos?limit=3&offset=${offset}`);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json().total).toBe(7);
      seen.push(...res.json().repos.map((r: { id: number }) => r.id));
    }
    expect(seen).toEqual(ids);
    expect((await get("/api/repos?limit=3&offset=30")).json()).toMatchObject({
      repos: [],
      total: 7,
    });
  });

  it("filters by name before paging, ignoring accents", async () => {
    await createRepoWithTeam(undefined, "Café Robot");
    await createRepoWithTeam(undefined, "cafe sensor");
    await seed(4);
    const res = await get("/api/repos?q=cafe&limit=1&offset=1");
    expect(res.json().total).toBe(2);
    expect(res.json().repos.map((r: { name: string }) => r.name)).toEqual(["cafe sensor"]);
    const unpaged = await get("/api/repos?q=cafe");
    expect(unpaged.json().repos).toHaveLength(2);
    expect(unpaged.json()).not.toHaveProperty("total");
  });

  it("rejects an out-of-range limit", async () => {
    expect((await get("/api/repos?limit=201")).statusCode).toBe(400);
    expect((await get("/api/repos?limit=0")).statusCode).toBe(400);
  });
});
