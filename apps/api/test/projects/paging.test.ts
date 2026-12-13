import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, buildTestApp, createUserWithCapabilities, truncateAll } from "../helpers.js";
import { createChallenge, createRepoWithTeam } from "../queue/fixtures.js";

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

  it("finds a multi-word match that sits beyond the first page", async () => {
    await seed(60);
    const late = (await createRepoWithTeam(undefined, "Nuñez Robot Júpiter")).repoId;
    const res = await get("/api/repos?q=jupiter  nunez&limit=50");
    expect(res.json().total).toBe(1);
    expect(ids(res)).toEqual([late]);
    expect((await get("/api/repos?limit=50")).json().total).toBe(61);
  });

  it("rejects an out-of-range limit", async () => {
    expect((await get("/api/repos?limit=201")).statusCode).toBe(400);
    expect((await get("/api/repos?limit=0")).statusCode).toBe(400);
  });
});

const ids = (res: { json(): { repos: { id: number }[] } }) =>
  res.json().repos.map((repo) => repo.id);

async function link(repoId: number, commits: number, pulls: number) {
  await pool.query(
    `INSERT INTO github_repo_links (repo_id, installation_id, github_repo_id, full_name) VALUES ($1::int, 1, $1::int, $2)`,
    [repoId, `team/${repoId}`],
  );
  for (let i = 0; i < commits; i++)
    await pool.query(
      `INSERT INTO github_commits (repo_id, sha, committed_at) VALUES ($1, $2, now())`,
      [repoId, `sha-${repoId}-${i}`],
    );
  for (let i = 0; i < pulls; i++)
    await pool.query(
      `INSERT INTO github_pull_requests (repo_id, number, state, opened_at) VALUES ($1, $2, 'open', now())`,
      [repoId, i + 1],
    );
}

describe("GET /api/repos filters, sort and counts (H18, H46)", () => {
  it("filters by submission status and reports counts over every other filter", async () => {
    const [a, b, c, d] = (await seed(4)) as [number, number, number, number];
    await pool.query(`UPDATE repos SET submission_status='draft' WHERE id = ANY($1)`, [[a, c]]);
    const submitted = await get("/api/repos?submission=submitted&limit=1&offset=1");
    expect(submitted.json().total).toBe(2);
    expect(ids(submitted)).toEqual([d]);
    expect(submitted.json().counts).toEqual({ draft: 2, submitted: 2 });
    expect(ids(await get("/api/repos?submission=draft"))).toEqual([a, c]);
    const named = await get("/api/repos?q=paged 0&submission=draft&limit=10");
    expect(named.json().counts).toEqual({ draft: 2, submitted: 2 });
    const none = await get("/api/repos?q=nomatch&limit=10");
    expect(none.json()).toMatchObject({ total: 0, counts: { draft: 0, submitted: 0 } });
  });

  it("filters by challenge and by active member", async () => {
    const [a, b, c] = (await seed(3)) as [number, number, number];
    const challenge = await createChallenge();
    await pool.query(
      `INSERT INTO project_challenges (repo_id, challenge_id) VALUES ($1,$3),($2,$3)`,
      [a, c, challenge],
    );
    const byChallenge = await get(`/api/repos?challengeId=${challenge}&limit=10`);
    expect(ids(byChallenge)).toEqual([a, c]);
    expect(byChallenge.json().total).toBe(2);
    const { rows } = await pool.query(
      `SELECT user_id FROM submissions WHERE repo_id = ANY($1) ORDER BY repo_id`,
      [[b, c]],
    );
    const members = rows.map((row) => row.user_id).join(",");
    expect(ids(await get(`/api/repos?memberIds=${members}`))).toEqual([b, c]);
    expect(ids(await get(`/api/repos?memberIds=${members}&challengeId=${challenge}`))).toEqual([c]);
    expect((await get("/api/repos?memberIds=abc")).statusCode).toBe(400);
  });

  it("sorts by name and by activity with a stable id tiebreaker across pages", async () => {
    const [a, b, c, d] = (await seed(4)) as [number, number, number, number];
    await pool.query(`UPDATE repos SET name = 'Zeta' WHERE id=$1`, [a]);
    await pool.query(`UPDATE repos SET name = 'álamo' WHERE id=$1`, [b]);
    expect(ids(await get("/api/repos?sort=name"))).toEqual([b, c, d, a]);
    expect(ids(await get("/api/repos?sort=name&dir=desc"))).toEqual([a, d, c, b]);
    await link(b, 3, 0);
    await link(c, 3, 2);
    await link(d, 1, 5);
    expect(ids(await get("/api/repos?sort=commits&dir=desc"))).toEqual([b, c, d, a]);
    expect(ids(await get("/api/repos?sort=commits"))).toEqual([a, d, b, c]);
    expect(ids(await get("/api/repos?sort=pullRequests&dir=desc"))).toEqual([d, c, b, a]);
    const seen: number[] = [];
    for (const offset of [0, 2]) {
      seen.push(...ids(await get(`/api/repos?sort=commits&dir=desc&limit=2&offset=${offset}`)));
    }
    expect(seen).toEqual([b, c, d, a]);
    expect((await get("/api/repos?sort=bogus")).statusCode).toBe(400);
  });

  it("limits activity sorts to project readers", async () => {
    const editor = await createUserWithCapabilities([CAPABILITIES.PROJECTS_EDIT]);
    const res = await app.inject({
      method: "GET",
      url: "/api/repos?sort=commits",
      headers: asUser(editor),
    });
    expect(res.statusCode).toBe(403);
    expect(
      (await app.inject({ method: "GET", url: "/api/repos?sort=name", headers: asUser(editor) }))
        .statusCode,
    ).toBe(200);
  });

  it("restricts GitHub activity to the requested projects", async () => {
    const [a, b, c] = (await seed(3)) as [number, number, number];
    await link(a, 1, 0);
    await link(b, 2, 0);
    await link(c, 3, 0);
    const res = await get(`/api/projects/github-activity?repoIds=${a},${c}&limit=10`);
    expect(res.json().teams.map((team: { repoId: number }) => team.repoId)).toEqual([a, c]);
    expect(res.json().total).toBe(2);
    const all = await get("/api/projects/github-activity");
    expect(all.json().teams).toHaveLength(3);
  });
});
