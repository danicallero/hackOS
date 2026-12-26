import "./env.js";
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

const getApp = useTestApp();

async function project(name: string, memberId?: number): Promise<number> {
  const { rows } = await pool.query(
    `INSERT INTO repos (name, submission_status) VALUES ($1, 'draft') RETURNING id`,
    [name],
  );
  if (memberId)
    await pool.query(
      `INSERT INTO submissions (repo_id, user_id, status) VALUES ($1, $2, 'active')`,
      [rows[0].id, memberId],
    );
  return rows[0].id;
}

async function link(repoId: number, githubRepoId: number) {
  await pool.query(
    `INSERT INTO github_repo_links (repo_id, installation_id, github_repo_id, full_name) VALUES ($1, 9, $2, $3)`,
    [repoId, githubRepoId, `org/repo-${githubRepoId}`],
  );
}

const sign = (body: string) => `sha256=${createHmac("sha256", "whsec").update(body).digest("hex")}`;

async function webhook(server: App, event: string, payload: unknown, signature?: string) {
  const body = JSON.stringify(payload);
  return server.inject({
    method: "POST",
    url: "/api/github/webhook",
    headers: {
      "content-type": "application/json",
      "x-github-event": event,
      "x-hub-signature-256": signature ?? sign(body),
    },
    payload: body,
  });
}

describe("project GitHub link", () => {
  it("is only readable by active members", async () => {
    const server = await getApp();
    const member = await createUser();
    const stranger = await createUser();
    const repoId = await project("Team", member);
    const ok = await server.inject({
      method: "GET",
      url: `/api/me/projects/${repoId}/github`,
      headers: asUser(member),
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ configured: true, link: null });
    const denied = await server.inject({
      method: "GET",
      url: `/api/me/projects/${repoId}/github`,
      headers: asUser(stranger),
    });
    expect(denied.statusCode).toBe(403);
  });

  it("returns a GitHub App install URL bound to the member", async () => {
    const server = await getApp();
    const member = await createUser();
    const repoId = await project("Team", member);
    const res = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/github/install`,
      headers: { ...asUser(member), "idempotency-key": crypto.randomUUID() },
      payload: {},
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().url).toContain(
      "https://github.com/apps/hackos-test/installations/new?state=",
    );
    const authorize = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/github/install`,
      headers: { ...asUser(member), "idempotency-key": crypto.randomUUID() },
      payload: { authorize: true },
    });
    expect(authorize.json().url).toContain("https://github.com/login/oauth/authorize?");
  });

  it("rejects a callback whose state belongs to another user", async () => {
    const server = await getApp();
    const member = await createUser();
    const other = await createUser();
    const repoId = await project("Team", member);
    const { signState } = await import("../../src/modules/github/client.js");
    const res = await server.inject({
      method: "GET",
      url: `/api/github/callback?installation_id=1&code=c&state=${encodeURIComponent(signState(member, repoId))}`,
      headers: asUser(other),
    });
    expect(res.statusCode).toBe(400);
  });

  it("returns an account link to the page it started from, declined or failed (H18)", async () => {
    const server = await getApp();
    const member = await createUser();
    const { signState } = await import("../../src/modules/github/client.js");
    const state = encodeURIComponent(signState(member, null, false, "onboarding"));
    const callback = async (query: string) =>
      (
        await server.inject({
          method: "GET",
          url: `/api/github/callback?${query}&state=${state}`,
          headers: asUser(member),
        })
      ).headers.location;
    expect(await callback("error=access_denied")).toContain(
      "/onboarding?step=networking&github=cancelled",
    );
    vi.stubGlobal("fetch", async () => Response.json({ error: "bad_verification_code" }));
    expect(await callback("code=c")).toContain("/onboarding?step=networking&github=failed");
    vi.unstubAllGlobals();
  });

  it("hands a mobile-app flow back to the app without a browser session", async () => {
    const server = await getApp();
    const member = await createUser();
    const repoId = await project("Team", member);
    const { signState } = await import("../../src/modules/github/client.js");
    const state = encodeURIComponent(signState(member, repoId, true));
    const res = await server.inject({
      method: "GET",
      url: `/api/github/callback?installation_id=1&code=c&state=${state}`,
    });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(
      `hackos://github-callback?installation_id=1&code=c&state=${state}`,
    );
  });

  it("starts a mobile-app link whose state completes only for its member", async () => {
    const server = await getApp();
    const member = await createUser();
    const other = await createUser();
    const repoId = await project("Team", member);
    const started = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/github/install`,
      headers: { ...asUser(member), "idempotency-key": crypto.randomUUID() },
      payload: { app: true },
    });
    const state = new URL(started.json().url).searchParams.get("state") as string;
    const { verifyState } = await import("../../src/modules/github/client.js");
    expect(verifyState(state)).toMatchObject({ userId: member, repoId, app: true });
    const stolen = await server.inject({
      method: "POST",
      url: "/api/me/github/complete",
      headers: { ...asUser(other), "idempotency-key": crypto.randomUUID() },
      payload: { code: "c", state, installationId: 1 },
    });
    expect(stolen.statusCode).toBe(400);
  });

  it("sends an expired session through login and back to the callback (H18)", async () => {
    const server = await getApp();
    const path = "/api/github/callback?installation_id=1&code=c&state=s";
    const res = await server.inject({ method: "GET", url: path });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toContain(`/login?next=${encodeURIComponent(path)}`);
  });

  it("reports an invalid app private key as a clear error, not a 500", async () => {
    const { installationToken } = await import("../../src/modules/github/client.js");
    await expect(installationToken(123)).rejects.toThrow(/private key is invalid/);
  });

  it("clears the project's URL on unlink only when it was the linked repository's", async () => {
    const server = await getApp();
    const member = await createUser();
    const linked = await project("Linked", member);
    const typed = await project("Typed", member);
    await link(linked, 101);
    await link(typed, 102);
    await pool.query(
      `UPDATE repos SET github_url = 'https://github.com/org/repo-101' WHERE id = $1`,
      [linked],
    );
    await pool.query(`UPDATE repos SET github_url = 'https://example.com/mine' WHERE id = $1`, [
      typed,
    ]);
    for (const repoId of [linked, typed]) {
      const res = await server.inject({
        method: "DELETE",
        url: `/api/me/projects/${repoId}/github`,
        headers: { ...asUser(member), "idempotency-key": crypto.randomUUID() },
      });
      expect(res.statusCode).toBe(200);
    }
    const { rows } = await pool.query(`SELECT id, github_url FROM repos ORDER BY id`);
    expect(rows).toEqual([
      { id: linked, github_url: null },
      { id: typed, github_url: "https://example.com/mine" },
    ]);
  });

  it("unlinks, audits and drops the tracked activity", async () => {
    const server = await getApp();
    const member = await createUser();
    const repoId = await project("Team", member);
    await link(repoId, 100);
    await pool.query(
      `INSERT INTO github_commits (repo_id, sha, author_login, committed_at) VALUES ($1, 'a', 'ada', now())`,
      [repoId],
    );
    const res = await server.inject({
      method: "DELETE",
      url: `/api/me/projects/${repoId}/github`,
      headers: { ...asUser(member), "idempotency-key": crypto.randomUUID() },
    });
    expect(res.statusCode).toBe(200);
    expect((await pool.query(`SELECT 1 FROM github_commits`)).rowCount).toBe(0);
    const { rows } = await pool.query(
      `SELECT action FROM audit_log WHERE entity_type = 'project_github_link'`,
    );
    expect(rows).toEqual([{ action: "unlink" }]);
  });
});

describe("GitHub webhook and ranking", () => {
  it("rejects an invalid signature", async () => {
    const server = await getApp();
    const res = await webhook(server, "push", { repository: { id: 1 }, commits: [] }, "sha256=bad");
    expect(res.statusCode).toBe(401);
  });

  it("records commits idempotently and ignores unlinked repositories", async () => {
    const server = await getApp();
    const repoId = await project("Team A");
    await link(repoId, 100);
    const push = {
      repository: { id: 100 },
      commits: [
        { id: "c1", author: { username: "ada" }, timestamp: new Date().toISOString() },
        { id: "c2", author: { username: "ada" }, timestamp: new Date().toISOString() },
      ],
    };
    expect((await webhook(server, "push", push)).statusCode).toBe(202);
    expect((await webhook(server, "push", push)).statusCode).toBe(202);
    expect((await webhook(server, "push", { ...push, repository: { id: 999 } })).statusCode).toBe(
      202,
    );
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM github_commits`);
    expect(rows[0].n).toBe(2);
  });

  it("ranks people and teams inside the hacking window only", async () => {
    const server = await getApp();
    await pool.query(
      `INSERT INTO event_config (id, hacking_starts_at, hacking_ends_at)
       VALUES (1, now() - interval '1 day', now() + interval '1 day')
       ON CONFLICT (id) DO UPDATE SET hacking_starts_at = EXCLUDED.hacking_starts_at,
         hacking_ends_at = EXCLUDED.hacking_ends_at`,
    );
    const a = await project("Team A");
    const b = await project("Team B");
    await link(a, 100);
    await link(b, 200);
    const at = new Date().toISOString();
    const before = new Date(Date.now() - 3 * 86_400_000).toISOString();
    await webhook(server, "push", {
      repository: { id: 100 },
      commits: [
        { id: "1", author: { username: "ada" }, timestamp: at },
        { id: "2", author: { username: "ada" }, timestamp: at },
        { id: "old", author: { username: "ada" }, timestamp: before },
      ],
    });
    await webhook(server, "push", {
      repository: { id: 200 },
      commits: [{ id: "3", author: { username: "bob" }, timestamp: at }],
    });
    await webhook(server, "pull_request", {
      repository: { id: 200 },
      pull_request: {
        number: 1,
        state: "closed",
        user: { login: "bob" },
        created_at: at,
        merged_at: at,
      },
    });
    const res = await server.inject({ method: "GET", url: "/api/tv/github" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.challenges).toEqual([]);
    expect(body.people).toEqual([
      { id: expect.any(String), name: "ada", commits: 2, pullRequests: 0, merged: 0 },
      { id: expect.any(String), name: "bob", commits: 1, pullRequests: 1, merged: 1 },
    ]);
    expect(body.projects).toEqual([
      {
        id: expect.any(Number),
        name: "Team A",
        commits: 2,
        pullRequests: 0,
        merged: 0,
        series: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
        delta: 2,
      },
      {
        id: expect.any(Number),
        name: "Team B",
        commits: 1,
        pullRequests: 1,
        merged: 1,
        series: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
        delta: 1,
      },
    ]);
  });
});

describe("challenge ranking on the TV board", () => {
  it("counts a multi-challenge project in each challenge and skips mandatory ones (H18)", async () => {
    const server = await getApp();
    await pool.query(
      `INSERT INTO event_config (id, hacking_starts_at, hacking_ends_at)
       VALUES (1, now() - interval '1 day', now() + interval '1 day')
       ON CONFLICT (id) DO UPDATE SET hacking_starts_at = EXCLUDED.hacking_starts_at,
         hacking_ends_at = EXCLUDED.hacking_ends_at`,
    );
    const ownerId = await createUser();
    const { rows: enterprises } = await pool.query(
      `INSERT INTO enterprises (name) VALUES ($1) RETURNING id`,
      [`tv-enterprise-${crypto.randomUUID()}`],
    );
    const { rows: sponsors } = await pool.query(
      `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2) RETURNING id`,
      [enterprises[0].id, ownerId],
    );
    const challenge = async (title: string, mandatory: boolean) =>
      (
        await pool.query(
          `INSERT INTO challenges (author, title, mandatory) VALUES ($1, $2, $3) RETURNING id`,
          [sponsors[0].id, title, mandatory],
        )
      ).rows[0].id as number;
    const sponsorA = await challenge("Sponsor A", false);
    const sponsorB = await challenge("Sponsor B", false);
    const everyone = await challenge("Everyone", true);
    const repo = await project("Multi");
    await link(repo, 300);
    for (const id of [sponsorA, sponsorB, everyone])
      await pool.query(`INSERT INTO project_challenges (repo_id, challenge_id) VALUES ($1, $2)`, [
        repo,
        id,
      ]);
    await webhook(server, "push", {
      repository: { id: 300 },
      commits: [{ id: "m1", author: { username: "ada" }, timestamp: new Date().toISOString() }],
    });
    const body = (await server.inject({ method: "GET", url: "/api/tv/github" })).json();
    expect(body.challenges.map((row: { title: string }) => row.title).sort()).toEqual([
      "Sponsor A",
      "Sponsor B",
    ]);
    for (const row of body.challenges) {
      expect(row).toMatchObject({ projects: 1, commits: 1, pullRequests: 0 });
    }
  });
});

describe("account link", () => {
  it("starts account authorization without admission, event access or a project (H1, H18)", async () => {
    const server = await getApp();
    const userId = await createUser();
    expect(
      (await pool.query(`SELECT user_id FROM user_roles WHERE user_id = $1`, [userId])).rowCount,
    ).toBe(0);
    const result = await server.inject({
      method: "POST",
      url: "/api/me/github/authorize",
      headers: { ...asUser(userId), "idempotency-key": crypto.randomUUID() },
      payload: {},
    });
    expect(result.statusCode).toBe(200);
    const url = new URL(result.json().url);
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("client");
    const { verifyState } = await import("../../src/modules/github/client.js");
    expect(verifyState(url.searchParams.get("state") as string)).toMatchObject({
      userId,
      repoId: null,
    });
  });

  it("asks GitHub to let the member pick another account when relinking", async () => {
    const server = await getApp();
    const userId = await createUser();
    const authorize = async (payload: object) =>
      new URL(
        (
          await server.inject({
            method: "POST",
            url: "/api/me/github/authorize",
            headers: { ...asUser(userId), "idempotency-key": crypto.randomUUID() },
            payload,
          })
        ).json().url,
      );
    expect((await authorize({})).searchParams.get("prompt")).toBeNull();
    expect((await authorize({ selectAccount: true })).searchParams.get("prompt")).toBe(
      "select_account",
    );
  });

  it("shows the linked status and unlinks without an audit entry", async () => {
    const server = await getApp();
    const userId = await createUser();
    await pool.query(
      `INSERT INTO github_accounts (user_id, github_id, login) VALUES ($1, 7, 'ada')`,
      [userId],
    );
    const status = await server.inject({
      method: "GET",
      url: "/api/me/github",
      headers: asUser(userId),
    });
    expect(status.json()).toEqual({ configured: true, login: "ada" });
    const res = await server.inject({
      method: "DELETE",
      url: "/api/me/github",
      headers: { ...asUser(userId), "idempotency-key": crypto.randomUUID() },
    });
    expect(res.statusCode).toBe(200);
    const { rows } = await pool.query(
      `SELECT action FROM audit_log WHERE entity_type = 'github_account'`,
    );
    // H53: unlinking one's own account is not an audit event.
    expect(rows).toEqual([]);
  });

  describe("names on the TV ranking follow the public profile (H18)", () => {
    async function linkedMember(server: App): Promise<number> {
      const userId = await createUserWithCapabilities([]);
      await pool.query(
        `UPDATE users SET name = 'Ada', surname = 'Lovelace', photo_key = 'profiles/' || id || '/photo/' || repeat('a', 32) || '.jpg', photo_updated_at = now() WHERE id = $1`,
        [userId],
      );
      await pool.query(
        `INSERT INTO github_accounts (user_id, github_id, login) VALUES ($1, 7, 'ada-gh')`,
        [userId],
      );
      const repoId = await project("Team A");
      await link(repoId, 100);
      const timestamp = new Date().toISOString();
      await webhook(server, "push", {
        repository: { id: 100 },
        commits: [
          { id: "1", author: { username: "Ada-GH" }, timestamp },
          { id: "2", author: { username: "ada-gh" }, timestamp },
          { id: "3", author: { username: "grace" }, timestamp },
        ],
      });
      return userId;
    }

    async function share(server: App, userId: number, settings: object) {
      const res = await server.inject({
        method: "PUT",
        url: "/api/me/public-profile",
        headers: { ...asUser(userId), "idempotency-key": crypto.randomUUID() },
        payload: {
          directoryVisible: true,
          showSurname: false,
          showPhoto: false,
          showProject: false,
          headline: null,
          locationNote: null,
          ...settings,
        },
      });
      expect(res.statusCode).toBe(200);
    }

    /** Starts from an expired cache, as the screen does after 15 s. */
    async function ranking(server: App) {
      const { invalidateSharedCache } = await import("../../src/lib/shared-cache.js");
      await invalidateSharedCache("tv");
      const res = await server.inject({ method: "GET", url: "/api/tv/github" });
      expect(res.statusCode).toBe(200);
      return { raw: res.body, names: res.json().people.map((row: { name: string }) => row.name) };
    }

    it("shows only the GitHub username without a public profile", async () => {
      const server = await getApp();
      const userId = await linkedMember(server);
      const without = await ranking(server);
      expect(without.names).toEqual(["ada-gh", "grace"]);
      expect(without.raw).not.toMatch(/Ada |Lovelace/);

      await share(server, userId, { directoryVisible: false, showSurname: true, showPhoto: true });
      const hidden = await ranking(server);
      expect(hidden.names).toEqual(["ada-gh", "grace"]);
      expect(hidden.raw).not.toMatch(/Ada |Lovelace|photo/);
    });

    it("shows the full name when the profile shares the surname", async () => {
      const server = await getApp();
      const userId = await linkedMember(server);
      await share(server, userId, { showSurname: true });
      expect((await ranking(server)).names).toEqual(["Ada Lovelace", "grace"]);
    });

    it("keeps a hidden surname and the photo out of the response", async () => {
      const server = await getApp();
      const userId = await linkedMember(server);
      await share(server, userId, {});
      const hiddenPhoto = await ranking(server);
      expect(hiddenPhoto.names).toEqual(["Ada", "grace"]);
      expect(hiddenPhoto.raw).not.toMatch(/Lovelace|photo/);

      await share(server, userId, { showPhoto: true });
      expect((await ranking(server)).raw).not.toMatch(/Lovelace|photo/);
    });

    it("goes back to the GitHub username when the profile is switched off", async () => {
      const server = await getApp();
      const userId = await linkedMember(server);
      await share(server, userId, { showSurname: true });
      expect((await ranking(server)).names).toEqual(["Ada Lovelace", "grace"]);
      await share(server, userId, { directoryVisible: false, showSurname: true });
      const off = await ranking(server);
      expect(off.names).toEqual(["ada-gh", "grace"]);
      expect(off.raw).not.toContain("Lovelace");
    });
  });
});

describe("GitHub activity for project staff (H18)", () => {
  it("counts commits and pull requests per team and per person, only for project readers", async () => {
    const server = await getApp();
    const reader = await createUserWithCapabilities(["projects:read"]);
    const member = await createUser();
    const repoId = await project("Team", member);
    await link(repoId, 1);
    await pool.query(`UPDATE users SET name='Ada', surname='Lovelace' WHERE id=$1`, [member]);
    await pool.query(
      `INSERT INTO github_accounts (user_id, github_id, login) VALUES ($1, 7, 'Ada')`,
      [member],
    );
    await pool.query(
      `INSERT INTO github_commits (repo_id, sha, author_login, committed_at) VALUES
         ($1, 'a', 'ada', now()), ($1, 'b', 'ada', now()), ($1, 'c', 'grace', now())`,
      [repoId],
    );
    await pool.query(
      `INSERT INTO github_pull_requests (repo_id, number, author_login, state, merged_at, opened_at)
       VALUES ($1, 1, 'ada', 'closed', now(), now()), ($1, 2, 'grace', 'open', NULL, now())`,
      [repoId],
    );
    const teams = await server.inject({
      method: "GET",
      url: "/api/projects/github-activity",
      headers: asUser(reader),
    });
    expect(teams.json().teams).toEqual([{ repoId, commits: 3, pullRequests: 2, merged: 1 }]);
    const people = await server.inject({
      method: "GET",
      url: `/api/projects/${repoId}/github-activity`,
      headers: asUser(reader),
    });
    expect(people.statusCode, people.body).toBe(200);
    expect(people.json().people).toEqual([
      { login: "ada", name: "Ada Lovelace", commits: 2, pullRequests: 1, merged: 1 },
      { login: "grace", name: null, commits: 1, pullRequests: 1, merged: 0 },
    ]);
    expect(people.json().totals).toEqual({ commits: 3, pullRequests: 2, merged: 1 });
    const denied = await server.inject({
      method: "GET",
      url: "/api/projects/github-activity",
      headers: asUser(member),
    });
    expect(denied.statusCode).toBe(403);
  });

  it("pages the team list on request and keeps the unpaged shape", async () => {
    const server = await getApp();
    const reader = await createUserWithCapabilities(["projects:read"]);
    const repoIds: number[] = [];
    for (let i = 0; i < 5; i++) {
      const repoId = await project(`Team ${i}`);
      await link(repoId, 100 + i);
      repoIds.push(repoId);
    }
    const get = (query = "") =>
      server.inject({
        method: "GET",
        url: `/api/projects/github-activity${query}`,
        headers: asUser(reader),
      });
    const unpaged = await get();
    expect(Object.keys(unpaged.json())).toEqual(["teams"]);
    expect(unpaged.json().teams.map((t: { repoId: number }) => t.repoId)).toEqual(repoIds);
    const seen: number[] = [];
    for (const offset of [0, 2, 4]) {
      const page = await get(`?limit=2&offset=${offset}`);
      expect(page.json().total).toBe(5);
      seen.push(...page.json().teams.map((t: { repoId: number }) => t.repoId));
    }
    expect(seen).toEqual(repoIds);
    expect((await get("?limit=500")).statusCode).toBe(400);
  });
});
