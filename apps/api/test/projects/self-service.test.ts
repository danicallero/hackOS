import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { SSE_TOPICS } from "@hackos/shared/events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { admitParticipant, createChallenge, setHackingWindow } from "./fixtures.js";

/**
 * H19/H20 self-service on an EXISTING project: edit metadata, invite/accept
 * /decline teammates, leave, delete as the sole remaining member. Every
 * mutation is additionally gated by the hacking window
 * (assertWithinHackingWindow) and, for invites, by "admitted participant"
 * eligibility on the invitee (hasEventAccess) — see service.ts.
 *
 * Projects here are seeded through the staff-side POST /api/repos (H18) so
 * each test controls the hacking window independently of H19's creation
 * policy, which is a separate, unrelated gate from the one under test.
 */

const getApp = useTestApp();

beforeEach(async () => {
  await pool.query(`UPDATE queue_settings SET schedule_start_at = NULL WHERE id = 1`);
});

/** Staff-created repo with `memberUserIds` as ACTIVE (default status) members. */
async function seedRepo(name: string, memberUserIds: number[]): Promise<number> {
  const server = await getApp();
  const editor = await createUserWithCapabilities([CAPABILITIES.PROJECTS_EDIT]);
  const res = await server.inject({
    method: "POST",
    url: "/api/repos",
    headers: asUser(editor),
    payload: { name, memberUserIds },
  });
  expect(res.statusCode).toBe(200);
  const id = res.json().id as number;
  // Participants edit drafts only; a submitted project is frozen (H20, H21).
  await pool.query(`UPDATE repos SET submission_status='draft', submitted_at=NULL WHERE id=$1`, [
    id,
  ]);
  return id;
}

async function addNativeMember(repoId: number, userId: number, _email: string) {
  await pool.query(
    `INSERT INTO submissions(repo_id,user_id,status) VALUES($1,$2,'active') ON CONFLICT DO NOTHING`,
    [repoId, userId],
  );
}

describe("PATCH /api/me/projects/:id (H19/H20 self-edit)", () => {
  it("lets an active member edit metadata, audited (source: participant)", async () => {
    const server = await getApp();
    const owner = await createUser();
    const repoId = await seedRepo("Before", [owner]);
    await setHackingWindow(true);

    const res = await server.inject({
      method: "PATCH",
      url: `/api/me/projects/${repoId}`,
      headers: asUser(owner),
      payload: { name: "After", description: "Updated by participant" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ name: "After", description: "Updated by participant" });

    const audit = await pool.query(
      `SELECT source FROM audit_log WHERE entity_type = 'project' AND entity_id = $1 AND action = 'update'`,
      [String(repoId)],
    );
    expect(audit.rows).toEqual([{ source: "participant" }]);
  });

  it("lets a native-matched member edit too", async () => {
    const server = await getApp();
    const owner = await createUser();
    const repoId = await seedRepo("native Team", []);
    await addNativeMember(repoId, owner, "owner@native.test");
    await setHackingWindow(true);

    const res = await server.inject({
      method: "PATCH",
      url: `/api/me/projects/${repoId}`,
      headers: asUser(owner),
      payload: { name: "Renamed" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().name).toBe("Renamed");
  });

  it("403s for a non-member", async () => {
    const server = await getApp();
    const owner = await createUser();
    const stranger = await createUser();
    const repoId = await seedRepo("Mine", [owner]);
    await setHackingWindow(true);

    const res = await server.inject({
      method: "PATCH",
      url: `/api/me/projects/${repoId}`,
      headers: asUser(stranger),
      payload: { name: "Hijacked" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("403s outside the hacking window", async () => {
    const server = await getApp();
    const owner = await createUser();
    const repoId = await seedRepo("Mine", [owner]);
    await setHackingWindow(false);

    const res = await server.inject({
      method: "PATCH",
      url: `/api/me/projects/${repoId}`,
      headers: asUser(owner),
      payload: { name: "Nope" },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("POST /api/me/projects/:id/invites (H19/H20)", () => {
  it("invites an admitted, account-holding invitee and notifies them", async () => {
    const server = await getApp();
    const owner = await createUser();
    const invitee = await createUser({ email: "invitee@test.local" });
    await admitParticipant(invitee);
    const repoId = await seedRepo("Team", [owner]);
    await setHackingWindow(true);

    const res = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites`,
      headers: asUser(owner),
      payload: { email: "invitee@test.local" },
    });
    expect(res.statusCode).toBe(200);

    const submission = await pool.query(
      `SELECT status, invited_by FROM submissions WHERE repo_id = $1 AND user_id = $2`,
      [repoId, invitee],
    );
    expect(submission.rows[0]).toMatchObject({ status: "invited", invited_by: owner });

    const outbox = await pool.query(`SELECT category FROM notification_outbox WHERE user_id = $1`, [
      invitee,
    ]);
    expect(outbox.rows.length).toBeGreaterThan(0);
    expect(outbox.rows.every((r: { category: string }) => r.category === "project")).toBe(true);

    // Still pending, not yet an active member: doesn't show in myProjects.
    const mine = await server.inject({
      method: "GET",
      url: "/api/me/projects",
      headers: asUser(invitee),
    });
    expect(mine.json().projects).toHaveLength(0);

    const pending = await server.inject({
      method: "GET",
      url: "/api/me/projects/invites",
      headers: asUser(invitee),
    });
    expect(pending.json().invites).toEqual([
      expect.objectContaining({ projectId: repoId, name: "Team", invitedBy: "Test User" }),
    ]);
    await pool.query(`UPDATE users SET surname='Organizer' WHERE id=$1`, [owner]);
    const named = await server.inject({
      method: "GET",
      url: "/api/me/projects/invites",
      headers: asUser(invitee),
    });
    expect(named.json().invites[0].invitedBy).toBe("Test User Organizer");
    await pool.query(`UPDATE users SET anonymized_at=now() WHERE id=$1`, [owner]);
    const removed = await server.inject({
      method: "GET",
      url: "/api/me/projects/invites",
      headers: asUser(invitee),
    });
    expect(removed.json().invites[0].invitedBy).toBeNull();
  });

  it("403s when the inviter isn't an active member", async () => {
    const server = await getApp();
    const owner = await createUser();
    const stranger = await createUser();
    const invitee = await createUser({ email: "invitee2@test.local" });
    await admitParticipant(invitee);
    const repoId = await seedRepo("Team", [owner]);
    await setHackingWindow(true);

    const res = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites`,
      headers: asUser(stranger),
      payload: { email: "invitee2@test.local" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("404s when the invitee has no account", async () => {
    const server = await getApp();
    const owner = await createUser();
    const repoId = await seedRepo("Team", [owner]);
    await setHackingWindow(true);

    const res = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites`,
      headers: asUser(owner),
      payload: { email: "ghost@nowhere.test" },
    });
    expect(res.statusCode).toBe(404);
  });

  it("403s when the invitee isn't an admitted participant", async () => {
    const server = await getApp();
    const owner = await createUser();
    await createUser({ email: "unadmitted@test.local" });
    const repoId = await seedRepo("Team", [owner]);
    await setHackingWindow(true);

    const res = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites`,
      headers: asUser(owner),
      payload: { email: "unadmitted@test.local" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("409s when inviting an already-active member of the same project", async () => {
    const server = await getApp();
    const owner = await createUser();
    const teammate = await createUser({ email: "teammate@test.local" });
    await admitParticipant(teammate);
    const repoId = await seedRepo("Team", [owner, teammate]);
    await setHackingWindow(true);

    const res = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites`,
      headers: asUser(owner),
      payload: { email: "teammate@test.local" },
    });
    expect(res.statusCode).toBe(409);
  });

  it("403s outside the hacking window", async () => {
    const server = await getApp();
    const owner = await createUser();
    const invitee = await createUser({ email: "invitee3@test.local" });
    await admitParticipant(invitee);
    const repoId = await seedRepo("Team", [owner]);
    await setHackingWindow(false);

    const res = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites`,
      headers: asUser(owner),
      payload: { email: "invitee3@test.local" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("is idempotent under the same Idempotency-Key", async () => {
    const server = await getApp();
    const owner = await createUser();
    const invitee = await createUser({ email: "invitee4@test.local" });
    await admitParticipant(invitee);
    const repoId = await seedRepo("Team", [owner]);
    await setHackingWindow(true);
    const key = crypto.randomUUID();
    const payload = { email: "invitee4@test.local" };

    const a = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites`,
      headers: { ...asUser(owner), "idempotency-key": key },
      payload,
    });
    const b = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites`,
      headers: { ...asUser(owner), "idempotency-key": key },
      payload,
    });
    expect(a.statusCode).toBe(200);
    expect(b.statusCode).toBe(200);
    expect(b.headers["idempotency-replayed"]).toBe("true");

    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM submissions WHERE repo_id = $1 AND user_id = $2`,
      [repoId, invitee],
    );
    expect(rows[0].n).toBe(1);
  });

  it("enforces the recipient cooldown across email and contact IDs, and retries a throttled key", async () => {
    const server = await getApp();
    const owner = await createUser();
    const invitee = await createUser({ email: "cooldown@test.local" });
    await admitParticipant(invitee);
    await pool.query(`INSERT INTO diary_entries(owner_id,target_user_id) VALUES($1,$2)`, [
      owner,
      invitee,
    ]);
    const repoId = await seedRepo("Team", [owner]);
    await setHackingWindow(true);
    const url = `/api/me/projects/${repoId}/invites`;
    const first = await server.inject({
      method: "POST",
      url,
      headers: asUser(owner),
      payload: { email: "cooldown@test.local" },
    });
    expect(first.statusCode).toBe(200);

    const key = crypto.randomUUID();
    const request = {
      method: "POST" as const,
      url,
      headers: { ...asUser(owner), "idempotency-key": key },
      payload: { userId: invitee },
    };
    const blocked = await server.inject(request);
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);

    // Simulate expiry without a minute-long test: a 429 must not poison the
    // idempotency key, so retrying the original request can now succeed.
    const { valkey } = await import("../../src/lib/valkey.js");
    await valkey.del(`ratelimit:project-invite-recipient:${owner}:${invitee}`);
    expect((await server.inject(request)).statusCode).toBe(200);
  });

  it("limits each inviter to ten invitation attempts per ten minutes", async () => {
    const server = await getApp();
    const owner = await createUser();
    const repoId = await seedRepo("Team", [owner]);
    await setHackingWindow(true);
    const request = {
      method: "POST" as const,
      url: `/api/me/projects/${repoId}/invites`,
      headers: asUser(owner),
      payload: { email: "unknown@test.local" },
    };
    for (let i = 0; i < 10; i++) {
      expect((await server.inject(request)).statusCode).toBe(404);
    }
    const blocked = await server.inject(request);
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
  });
});

describe("POST /api/me/projects/invites/:id/accept|decline (H19/H20)", () => {
  async function invite(): Promise<{ repoId: number; owner: number; invitee: number }> {
    const server = await getApp();
    const owner = await createUser();
    const invitee = await createUser({ email: `inv-${crypto.randomUUID()}@test.local` });
    await admitParticipant(invitee);
    const repoId = await seedRepo("Team", [owner]);
    await setHackingWindow(true);
    const invEmail = (await pool.query(`SELECT email FROM users WHERE id = $1`, [invitee])).rows[0]
      .email;
    const res = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites`,
      headers: asUser(owner),
      payload: { email: invEmail },
    });
    expect(res.statusCode).toBe(200);
    return { repoId, owner, invitee };
  }

  it("lets the invited user accept, becoming an active member visible in myProjects", async () => {
    const server = await getApp();
    const { repoId, invitee } = await invite();

    const res = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites/accept`,
      headers: asUser(invitee),
    });
    expect(res.statusCode).toBe(200);

    const status = await pool.query(
      `SELECT status, responded_at FROM submissions WHERE repo_id = $1 AND user_id = $2`,
      [repoId, invitee],
    );
    expect(status.rows[0].status).toBe("active");
    expect(status.rows[0].responded_at).not.toBeNull();

    const mine = await server.inject({
      method: "GET",
      url: "/api/me/projects",
      headers: asUser(invitee),
    });
    expect(mine.json().projects.map((p: { id: number }) => p.id)).toContain(repoId);
  });

  it("404s when someone other than the invitee tries to accept/decline", async () => {
    const server = await getApp();
    const { repoId, owner } = await invite();

    const acceptAsOwner = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites/accept`,
      headers: asUser(owner),
    });
    expect(acceptAsOwner.statusCode).toBe(404);

    const declineAsOwner = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites/decline`,
      headers: asUser(owner),
    });
    expect(declineAsOwner.statusCode).toBe(404);
  });

  it("lets the invited user decline, retaining the explicit declined membership state", async () => {
    const server = await getApp();
    const { repoId, invitee } = await invite();

    const res = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites/decline`,
      headers: asUser(invitee),
    });
    expect(res.statusCode).toBe(200);

    const { rowCount } = await pool.query(
      `SELECT 1 FROM submissions WHERE repo_id = $1 AND user_id = $2 AND status='invited'`,
      [repoId, invitee],
    );
    expect(rowCount).toBe(0);
  });

  it("403s outside the hacking window", async () => {
    const { repoId, invitee } = await invite();
    await setHackingWindow(false);
    const server = await getApp();

    const res = await server.inject({
      method: "POST",
      url: `/api/me/projects/${repoId}/invites/accept`,
      headers: asUser(invitee),
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("DELETE /api/me/projects/:id/leave (H19/H20)", () => {
  it("409s the last remaining member", async () => {
    const server = await getApp();
    const owner = await createUser();
    const repoId = await seedRepo("Solo", [owner]);
    await setHackingWindow(true);

    const res = await server.inject({
      method: "DELETE",
      url: `/api/me/projects/${repoId}/leave`,
      headers: asUser(owner),
    });
    expect(res.statusCode).toBe(409);
  });

  it("lets a non-last member leave; they're no longer counted as a member", async () => {
    const server = await getApp();
    const owner = await createUser();
    const teammate = await createUser();
    const repoId = await seedRepo("Duo", [owner, teammate]);
    await setHackingWindow(true);

    const res = await server.inject({
      method: "DELETE",
      url: `/api/me/projects/${repoId}/leave`,
      headers: asUser(teammate),
    });
    expect(res.statusCode).toBe(200);

    const mine = await server.inject({
      method: "GET",
      url: "/api/me/projects",
      headers: asUser(teammate),
    });
    expect(mine.json().projects).toHaveLength(0);

    const stillOwner = await server.inject({
      method: "GET",
      url: "/api/me/projects",
      headers: asUser(owner),
    });
    expect(
      stillOwner.json().projects[0].members.map((m: { userId: number | null }) => m.userId),
    ).toEqual([owner]);
  });

  it("403s outside the hacking window", async () => {
    const server = await getApp();
    const owner = await createUser();
    const teammate = await createUser();
    const repoId = await seedRepo("Duo", [owner, teammate]);
    await setHackingWindow(false);

    const res = await server.inject({
      method: "DELETE",
      url: `/api/me/projects/${repoId}/leave`,
      headers: asUser(teammate),
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("DELETE /api/me/projects/:id (H19/H20 sole-member delete)", () => {
  it("deletes the project when the caller is the sole member", async () => {
    const server = await getApp();
    const owner = await createUser();
    const repoId = await seedRepo("Solo", [owner]);
    await setHackingWindow(true);

    const res = await server.inject({
      method: "DELETE",
      url: `/api/me/projects/${repoId}`,
      headers: asUser(owner),
    });
    expect(res.statusCode).toBe(200);

    const { rowCount } = await pool.query(`SELECT 1 FROM repos WHERE id = $1`, [repoId]);
    expect(rowCount).toBe(0);
  });

  it("invalidates deleted queue entries on the scoped topic and queues participant refresh", async () => {
    const server = await getApp();
    const owner = await createUser();
    const repoId = await seedRepo("Solo in queue", [owner]);
    const challengeId = await createChallenge("Queue challenge");
    const { rows: groupRows } = await pool.query(
      `SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1`,
      [challengeId],
    );
    const queueGroupId = groupRows[0]?.queue_group_id as number | undefined;
    expect(queueGroupId).toBeDefined();
    const { rows: entryRows } = await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, position)
       VALUES ($1, $2, 'waiting', 1)
       RETURNING id`,
      [challengeId, repoId],
    );
    const entryId = entryRows[0].id as number;
    await setHackingWindow(true);

    const { valkey } = await import("../../src/lib/valkey.js");
    const queueBefore = Number((await valkey.get(`sse:seq:${SSE_TOPICS.QUEUE}`)) ?? 0);
    const publicTvBefore = Number((await valkey.get(`sse:seq:${SSE_TOPICS.PUBLIC_TV}`)) ?? 0);
    const userQueueBefore = Number(
      (await valkey.get(`sse:seq:${SSE_TOPICS.USER_PREFIX}${owner}`)) ?? 0,
    );
    const response = await server.inject({
      method: "DELETE",
      url: `/api/me/projects/${repoId}`,
      headers: { ...asUser(owner), "idempotency-key": crypto.randomUUID() },
    });

    expect(response.statusCode).toBe(200);
    expect(
      (await pool.query(`SELECT 1 FROM queue_entries WHERE id = $1`, [entryId])).rowCount,
    ).toBe(0);
    expect(await valkey.get(`sse:seq:${SSE_TOPICS.QUEUE}`)).toBe(String(queueBefore + 1));
    expect(await valkey.get(`sse:seq:${SSE_TOPICS.PUBLIC_TV}`)).toBe(String(publicTvBefore + 1));
    // Queue invalidation plus targeted session/navigation refresh (#892). The
    // latter is broadcast from the onResponse hook, after inject() may resolve.
    await vi.waitFor(async () =>
      expect(await valkey.get(`sse:seq:${SSE_TOPICS.USER_PREFIX}${owner}`)).toBe(
        String(userQueueBefore + 2),
      ),
    );

    const { getQueue } = await import("../../src/lib/queues.js");
    const { QUEUE_PARTICIPANT_INVALIDATIONS } = await import("../../src/modules/queue/notify.js");
    const invalidation = await getQueue(QUEUE_PARTICIPANT_INVALIDATIONS).getJob(
      `group-${queueGroupId}`,
    );
    expect(invalidation?.data).toEqual({ challengeId, queueGroupId });
  });

  it("rejects deletion before touching a project with mixed queue markers", async () => {
    const server = await getApp();
    const owner = await createUser();
    const repoId = await seedRepo("Mixed marker project", [owner]);
    const challengeId = await createChallenge("Synthetic queue challenge");
    await pool.query(`UPDATE challenges SET is_test_account = true WHERE id = $1`, [challengeId]);
    const { rows: entryRows } = await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, position)
       VALUES ($1, $2, 'waiting', 1)
       RETURNING id`,
      [challengeId, repoId],
    );
    const entryId = entryRows[0].id as number;
    await setHackingWindow(true);

    const response = await server.inject({
      method: "DELETE",
      url: `/api/me/projects/${repoId}`,
      headers: asUser(owner),
    });

    expect(response.statusCode).toBe(409);
    expect((await pool.query(`SELECT 1 FROM repos WHERE id = $1`, [repoId])).rowCount).toBe(1);
    expect(
      (await pool.query(`SELECT 1 FROM queue_entries WHERE id = $1`, [entryId])).rowCount,
    ).toBe(1);
  });

  it("409s when there's more than one member", async () => {
    const server = await getApp();
    const owner = await createUser();
    const teammate = await createUser();
    const repoId = await seedRepo("Duo", [owner, teammate]);
    await setHackingWindow(true);

    const res = await server.inject({
      method: "DELETE",
      url: `/api/me/projects/${repoId}`,
      headers: asUser(owner),
    });
    expect(res.statusCode).toBe(409);
  });

  it("403s outside the hacking window", async () => {
    const server = await getApp();
    const owner = await createUser();
    const repoId = await seedRepo("Solo", [owner]);
    await setHackingWindow(false);

    const res = await server.inject({
      method: "DELETE",
      url: `/api/me/projects/${repoId}`,
      headers: asUser(owner),
    });
    expect(res.statusCode).toBe(403);
  });

  it("is idempotent under the same Idempotency-Key", async () => {
    const server = await getApp();
    const owner = await createUser();
    const repoId = await seedRepo("Solo", [owner]);
    await setHackingWindow(true);
    const key = crypto.randomUUID();

    const a = await server.inject({
      method: "DELETE",
      url: `/api/me/projects/${repoId}`,
      headers: { ...asUser(owner), "idempotency-key": key },
    });
    const b = await server.inject({
      method: "DELETE",
      url: `/api/me/projects/${repoId}`,
      headers: { ...asUser(owner), "idempotency-key": key },
    });
    expect(a.statusCode).toBe(200);
    expect(b.statusCode).toBe(200);
    expect(b.headers["idempotency-replayed"]).toBe("true");
  });
});
