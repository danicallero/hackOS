import "./env.js";
import "./app-key-env.js";
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, useTestApp } from "../helpers.js";

/** H18: linking, history backfill, installation listing and removal of GitHub data. */

const getApp = useTestApp();

afterEach(() => vi.unstubAllGlobals());

const idem = (userId: number) => ({ ...asUser(userId), "idempotency-key": crypto.randomUUID() });

type Route = (url: URL) => Response | undefined;

/** Installation tokens, already expired so the client never caches them across tests. */
function installationTokenResponse(url: URL): Response | undefined {
  const token = url.pathname.match(/^\/app\/installations\/(\d+)\/access_tokens$/);
  if (!token) return undefined;
  return Response.json({
    token: `installation-${token[1]}`,
    expires_at: new Date(Date.now() - 1000).toISOString(),
  });
}

/** Fake GitHub: every installation gets a token; `route` answers the rest. */
function stubGithub(route: Route) {
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    const response = installationTokenResponse(url) ?? route(url);
    if (!response) throw new Error(`Unexpected GitHub URL: ${input}`);
    return response;
  });
}

/** Installation repositories chosen by the token the request carries. */
function stubRepos(byInstallation: Record<number, number[] | "fail">) {
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const token = installationTokenResponse(url);
    if (token) return token;
    const authorization = (init?.headers as Record<string, string>).Authorization ?? "";
    const ids = byInstallation[Number(authorization.split("installation-")[1])];
    if (!ids || ids === "fail") return Response.json({}, { status: 500 });
    const page = Number(url.searchParams.get("page") ?? 1);
    return Response.json({
      total_count: ids.length,
      repositories: ids
        .slice((page - 1) * 100, page * 100)
        .map((id) => ({ id, full_name: `org/repo-${id}`, private: false })),
    });
  });
}

async function project(memberId: number, status = "draft"): Promise<number> {
  const { rows } = await pool.query(
    `INSERT INTO repos (name, submission_status, submitted_at)
     VALUES ('Team', $1, CASE WHEN $1 = 'submitted' THEN now() END) RETURNING id`,
    [status],
  );
  await pool.query(`INSERT INTO submissions (repo_id, user_id, status) VALUES ($1, $2, 'active')`, [
    rows[0].id,
    memberId,
  ]);
  return rows[0].id;
}

async function installation(userId: number, installationId: number) {
  await pool.query(
    `INSERT INTO github_user_installations (user_id, installation_id) VALUES ($1, $2)`,
    [userId, installationId],
  );
}

async function linkedWithActivity(repoId: number, githubRepoId: number) {
  await pool.query(
    `INSERT INTO github_repo_links (repo_id, installation_id, github_repo_id, full_name)
     VALUES ($1, 9, $2, $3)`,
    [repoId, githubRepoId, `org/repo-${githubRepoId}`],
  );
  await pool.query(`UPDATE repos SET github_url = $2 WHERE id = $1`, [
    repoId,
    `https://github.com/org/repo-${githubRepoId}`,
  ]);
  await pool.query(
    `INSERT INTO github_commits (repo_id, sha, author_login, committed_at) VALUES ($1, 'old', 'ada', now())`,
    [repoId],
  );
  await pool.query(
    `INSERT INTO github_pull_requests (repo_id, number, author_login, state, opened_at)
     VALUES ($1, 1, 'ada', 'open', now())`,
    [repoId],
  );
}

const activityCount = async (repoId: number) =>
  (
    await pool.query(
      `SELECT (SELECT count(*) FROM github_commits WHERE repo_id = $1)
            + (SELECT count(*) FROM github_pull_requests WHERE repo_id = $1) AS n`,
      [repoId],
    )
  ).rows[0].n;

describe("installation repositories (H18)", () => {
  it("lists every page of an installation", async () => {
    const server = await getApp();
    const member = await createUser();
    const repoId = await project(member);
    await installation(member, 1);
    stubRepos({ 1: Array.from({ length: 101 }, (_, i) => i + 1) });
    const res = await server.inject({
      method: "GET",
      url: `/api/me/projects/${repoId}/github/repos`,
      headers: asUser(member),
    });
    expect(res.json().repos).toHaveLength(101);
    expect(res.json().partial).toBe(false);
  });

  it("reports a failed installation instead of hiding its repositories", async () => {
    const server = await getApp();
    const member = await createUser();
    const repoId = await project(member);
    await installation(member, 1);
    await installation(member, 2);
    stubRepos({ 1: [10], 2: "fail" });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const list = await server.inject({
      method: "GET",
      url: `/api/me/projects/${repoId}/github/repos`,
      headers: asUser(member),
    });
    expect(list.json()).toMatchObject({ partial: true, repos: [{ id: 10 }] });
    expect(log).toHaveBeenCalled();
    const link = await server.inject({
      method: "PUT",
      url: `/api/me/projects/${repoId}/github/repo`,
      headers: idem(member),
      payload: { githubRepoId: 20 },
    });
    expect(link.json().error.message).toContain("GitHub request failed (500)");
    log.mockRestore();
  });

  it("drops the previous repository's activity when the project switches repository", async () => {
    const server = await getApp();
    const member = await createUser();
    const repoId = await project(member);
    await installation(member, 1);
    await linkedWithActivity(repoId, 10);
    stubRepos({ 1: [10, 20] });
    const put = (githubRepoId: number) =>
      server.inject({
        method: "PUT",
        url: `/api/me/projects/${repoId}/github/repo`,
        headers: idem(member),
        payload: { githubRepoId },
      });
    expect((await put(10)).statusCode).toBe(200);
    expect(Number(await activityCount(repoId))).toBe(2);
    expect((await put(20)).statusCode).toBe(200);
    expect(Number(await activityCount(repoId))).toBe(0);
  });
});

describe("bulk pull recording (H18)", () => {
  it("preserves sequential upsert semantics with one write for duplicate and distinct pulls", async () => {
    const member = await createUser();
    const repoId = await project(member);
    const { recordPulls } = await import("../../src/modules/github/service.js");
    const querySpy = vi.spyOn(pool, "query");
    try {
      await recordPulls(pool, repoId, [
        {
          number: 1,
          login: "first",
          state: "open",
          mergedAt: null,
          openedAt: "2026-01-01T00:00:00Z",
        },
        {
          number: 2,
          login: "second",
          state: "open",
          mergedAt: null,
          openedAt: "2026-01-02T00:00:00Z",
        },
        {
          number: 1,
          login: "updated",
          state: "closed",
          mergedAt: "2026-01-03T00:00:00Z",
          openedAt: "2026-01-04T00:00:00Z",
        },
      ]);
      expect(querySpy).toHaveBeenCalledTimes(1);
    } finally {
      querySpy.mockRestore();
    }
    const { rows } = await pool.query(
      `SELECT number, author_login, state, opened_at FROM github_pull_requests WHERE repo_id = $1 ORDER BY number`,
      [repoId],
    );
    expect(
      rows.map((row) => [row.number, row.author_login, row.state, row.opened_at.toISOString()]),
    ).toEqual([
      [1, "updated", "closed", "2026-01-01T00:00:00.000Z"],
      [2, "second", "open", "2026-01-02T00:00:00.000Z"],
    ]);
  });
});

describe("history backfill (H18)", () => {
  it("is a retried job that fills the history once GitHub answers", async () => {
    const server = await getApp();
    const member = await createUser();
    const repoId = await project(member);
    await installation(member, 1);
    const { getQueue } = await import("../../src/lib/queues.js");
    const { GITHUB_BACKFILL_QUEUE, processGithubBackfill } = await import(
      "../../src/modules/github/backfill-queue.js"
    );
    const queue = getQueue(GITHUB_BACKFILL_QUEUE);
    await queue.obliterate({ force: true });
    stubRepos({ 1: [10] });
    const res = await server.inject({
      method: "PUT",
      url: `/api/me/projects/${repoId}/github/repo`,
      headers: idem(member),
      payload: { githubRepoId: 10 },
    });
    expect(res.statusCode).toBe(200);
    const [job] = await queue.getJobs(["waiting"]);
    expect(job?.data).toEqual({ repoId });
    expect(job?.opts.attempts).toBeGreaterThan(1);

    let down = true;
    stubGithub((url) => {
      if (down) return Response.json({}, { status: 502 });
      if (url.pathname.endsWith("/commits"))
        return Response.json([
          {
            sha: "c1",
            author: { login: "ada" },
            commit: { committer: { date: new Date().toISOString() }, author: null },
          },
        ]);
      return Response.json([]);
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(processGithubBackfill({ data: { repoId } })).rejects.toThrow(/502/);
    down = false;
    await processGithubBackfill({ data: { repoId } });
    expect(Number(await activityCount(repoId))).toBe(1);
    log.mockRestore();
  });
});

describe("App uninstall (H18, H53)", () => {
  it("removes links and activity, audited, keeping a submitted project's URL", async () => {
    const server = await getApp();
    const member = await createUser();
    const draft = await project(member);
    const submitted = await project(member, "submitted");
    await installation(member, 9);
    await linkedWithActivity(draft, 10);
    await linkedWithActivity(submitted, 20);
    const body = JSON.stringify({ action: "deleted", installation: { id: 9 } });
    const res = await server.inject({
      method: "POST",
      url: "/api/github/webhook",
      headers: {
        "content-type": "application/json",
        "x-github-event": "installation",
        "x-hub-signature-256": `sha256=${createHmac("sha256", "whsec").update(body).digest("hex")}`,
      },
      payload: body,
    });
    expect(res.statusCode).toBe(202);
    expect((await pool.query("SELECT 1 FROM github_repo_links")).rowCount).toBe(0);
    expect(Number(await activityCount(draft))).toBe(0);
    expect(Number(await activityCount(submitted))).toBe(0);
    const urls = await pool.query("SELECT github_url FROM repos ORDER BY id");
    expect(urls.rows).toEqual([
      { github_url: null },
      { github_url: "https://github.com/org/repo-20" },
    ]);
    const audits = await pool.query(
      "SELECT source, actor_id FROM audit_log WHERE entity_type = 'project_github_link'",
    );
    expect(audits.rows).toEqual([
      { source: "system", actor_id: null },
      { source: "system", actor_id: null },
    ]);
  });
});

describe("account link audit (H18, H53)", () => {
  it("audits only the displaced member on the installation flow", async () => {
    const server = await getApp();
    const previous = await createUser();
    const member = await createUser();
    const repoId = await project(member);
    await pool.query(
      `INSERT INTO github_accounts (user_id, github_id, login) VALUES ($1, 42, 'octocat')`,
      [previous],
    );
    await installation(previous, 5);
    stubGithub((url) => {
      if (url.pathname === "/login/oauth/access_token")
        return Response.json({ access_token: "user-token" });
      if (url.pathname === "/user") return Response.json({ id: 42, login: "octocat" });
      if (url.pathname === "/user/installations")
        return Response.json({ installations: [{ id: 5 }] });
      return undefined;
    });
    const { signState } = await import("../../src/modules/github/client.js");
    const res = await server.inject({
      method: "POST",
      url: "/api/me/github/complete",
      headers: idem(member),
      payload: { code: "c", state: signState(member, repoId, true), installationId: 5 },
    });
    expect(res.statusCode).toBe(200);
    const audits = await pool.query(
      `SELECT entity_id, action, actor_id FROM audit_log WHERE entity_type = 'github_account' ORDER BY id`,
    );
    // H53: taking the account from someone else is audited; linking one's own is not.
    expect(audits.rows).toEqual([
      { entity_id: String(previous), action: "unlink", actor_id: member },
    ]);
    const installs = await pool.query("SELECT user_id FROM github_user_installations");
    expect(installs.rows).toEqual([{ user_id: member }]);
  });
});
