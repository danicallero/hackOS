import "./env.js";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { createUser, useTestApp } from "../helpers.js";

/** Public TV pulse: totals, timeline and latest events (H18). */

const getApp = useTestApp();

async function repo(name: string, isTest = false): Promise<number> {
  const { rows } = await pool.query(
    `INSERT INTO repos (name, submission_status, is_test_account) VALUES ($1, 'draft', $2) RETURNING id`,
    [name, isTest],
  );
  return rows[0].id;
}

const commit = (repoId: number, sha: string, login: string | null, at: Date) =>
  pool.query(
    `INSERT INTO github_commits (repo_id, sha, author_login, committed_at) VALUES ($1, $2, $3, $4)`,
    [repoId, sha, login, at],
  );

const pull = (repoId: number, n: number, login: string, at: Date, merged: boolean) =>
  pool.query(
    `INSERT INTO github_pull_requests (repo_id, number, author_login, state, merged_at, opened_at)
     VALUES ($1, $2, $3, 'closed', $4, $5)`,
    [repoId, n, login, merged ? at : null, at],
  );

async function setWindow(from: Date | null, to: Date | null) {
  await pool.query(`UPDATE editions SET starts_at = $1, ends_at = $2 WHERE event_key = 'default'`, [
    from,
    to,
  ]);
}

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);

async function pulse() {
  const server = await getApp();
  const res = await server.inject({ method: "GET", url: "/api/tv/pulse" });
  expect(res.statusCode).toBe(200);
  return res.json();
}

describe("GET /api/tv/pulse", () => {
  it("totals match buckets, ignore test accounts and out-of-window activity", async () => {
    await getApp();
    await setWindow(ago(24), ago(-24));
    const a = await repo("Team A");
    const b = await repo("Team B");
    const fixture = await repo("Fixture", true);
    await commit(a, "1", "ada", ago(10));
    await commit(a, "2", "ada", ago(2));
    await commit(b, "3", "bob", ago(1));
    await commit(a, "anon", null, ago(1));
    await commit(a, "old", "ada", ago(60));
    await commit(fixture, "f", "zed", ago(1));
    await pull(b, 1, "bob", ago(3), true);
    await pull(b, 2, "bob", ago(4), false);
    await pull(fixture, 1, "zed", ago(1), true);

    const body = await pulse();
    expect(body.totals).toEqual({ commits: 3, pullRequests: 2, merged: 1, activeTeams: 2 });
    expect(body.buckets).toHaveLength(24);
    const sum = (key: "commits" | "pullRequests") =>
      body.buckets.reduce((n: number, bucket: Record<string, number>) => n + (bucket[key] ?? 0), 0);
    expect(sum("commits")).toBe(3);
    expect(sum("pullRequests")).toBe(2);
    expect(Date.parse(body.buckets[0]?.startsAt)).toBe(Date.parse(body.window.from));
  });

  it("buckets carry merged pull requests and distinct active projects", async () => {
    await getApp();
    await setWindow(ago(24), ago(-24));
    const userId = await createUser({ name: "Ada" });
    await pool.query(`UPDATE users SET surname = 'Lovelace' WHERE id = $1`, [userId]);
    await pool.query(
      `INSERT INTO github_accounts (user_id, github_id, login) VALUES ($1, 7, 'ada')`,
      [userId],
    );
    const a = await repo("Team A");
    for (let i = 0; i < 12; i++) await commit(a, `c${i}`, "Ada", ago(5 + i * 0.1));
    await pull(a, 1, "grace", ago(1), true);

    const { buckets } = await pulse();
    expect(buckets.reduce((n: number, b: { merged: number }) => n + b.merged, 0)).toBe(1);
    expect(buckets.every((b: { projects: number }) => b.projects <= 1)).toBe(true);
    expect(buckets.some((b: { projects: number }) => b.projects === 1)).toBe(true);
  });

  it("exposes no sensitive fields and works anonymously", async () => {
    await getApp();
    await setWindow(ago(24), ago(-24));
    const a = await repo("Team A");
    await commit(a, "deadbeefcafe", "ada", ago(1));
    await pull(a, 1, "ada", ago(1), false);
    const raw = JSON.stringify(await pulse());
    expect(raw).not.toContain("deadbeefcafe");
    expect(raw).not.toMatch(/sha|email|url|userId|repoId/i);
  });

  it("falls back to the last 24 hours in hourly buckets when the window is open", async () => {
    await getApp();
    await setWindow(null, null);
    const body = await pulse();
    expect(body.window).toEqual({ from: null, to: null });
    expect(body.buckets).toHaveLength(24);
    const span = Date.parse(body.buckets[1].startsAt) - Date.parse(body.buckets[0]?.startsAt);
    expect(span).toBe(3_600_000);
  });
});
