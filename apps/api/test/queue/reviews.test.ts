import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  createEnterpriseChallenges,
  mergeChallengesIntoOneGroup,
  queueGroupOf,
} from "./fixtures.js";

/**
 * Reviews overview (H46 gap-fill): admins see every challenge's evaluations;
 * a sponsor rep sees ONLY their own enterprise's — never another sponsor's,
 * never a global cross-event view. This is the confidentiality rule the
 * product owner called out explicitly.
 */

const getApp = useTestApp();

const SCALE_CRITERIA = [
  { key: "score", kind: "scale", label: { en: "Score", es: "Nota", gl: "Nota" }, min: 0, max: 10 },
];

async function createOwnedChallenge(ownerUserId: number, title: string): Promise<number> {
  const enterprise = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    `ent-${crypto.randomUUID()}`,
  ]);
  const sponsor = await pool.query(
    `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2) RETURNING id`,
    [enterprise.rows[0].id, ownerUserId],
  );
  const challenge = await pool.query(
    `INSERT INTO challenges (author, title, judging_panel_criteria) VALUES ($1, $2, $3::jsonb) RETURNING id`,
    [sponsor.rows[0].id, title, JSON.stringify(SCALE_CRITERIA)],
  );
  return challenge.rows[0].id;
}

async function createRoom(name: string): Promise<number> {
  const { rows } = await pool.query(
    `INSERT INTO rooms (name, status) VALUES ($1, 'active') RETURNING id`,
    [name],
  );
  return rows[0].id;
}

async function createEntry(
  challengeId: number,
  roomId: number | null,
  repoName: string,
  status: string,
  score?: number,
): Promise<number> {
  const repo = await pool.query(`INSERT INTO repos (name) VALUES ($1) RETURNING id`, [repoName]);
  const entry = await pool.query(
    `INSERT INTO queue_entries (challenge_id, repo_id, status, assigned_room_id)
     VALUES ($1, $2, 'completed', $3) RETURNING id`,
    [challengeId, repo.rows[0].id, roomId],
  );
  if (score !== undefined) {
    await pool.query(
      `INSERT INTO attempt_review (attempt_id, scores, status) VALUES ($1, $2::jsonb, $3)`,
      [entry.rows[0].id, JSON.stringify({ score }), status],
    );
  }
  return entry.rows[0].id;
}

describe("GET /api/queue/reviews (confidentiality)", () => {
  it("lets an admin see every challenge's reviews with the derived nota", async () => {
    const server = await getApp();
    const ownerA = await createUser();
    const ownerB = await createUser();
    const roomA = await createRoom("Room A");
    const roomB = await createRoom("Room B");
    const challengeA = await createOwnedChallenge(ownerA, "Challenge A");
    const challengeB = await createOwnedChallenge(ownerB, "Challenge B");
    await createEntry(challengeA, roomA, "Team A1", "submitted", 8);
    await createEntry(challengeB, roomB, "Team B1", "draft", 5);

    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const res = await server.inject({
      method: "GET",
      url: "/api/queue/reviews",
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(200);
    const { reviews } = res.json();
    expect(reviews).toHaveLength(2);
    const a1 = reviews.find((r: { repoName: string }) => r.repoName === "Team A1");
    expect(a1).toMatchObject({ status: "submitted", nota: 8, roomName: "Room A" });

    // Room filter narrows correctly.
    const filtered = await server.inject({
      method: "GET",
      url: `/api/queue/reviews?roomId=${roomB}`,
      headers: asUser(admin),
    });
    expect(filtered.json().reviews).toHaveLength(1);
    expect(filtered.json().reviews[0].repoName).toBe("Team B1");
  });

  it("collapses a shared queue review and lists every challenge the project applied to", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const { challengeIds } = await createEnterpriseChallenges(2, [SCALE_CRITERIA, SCALE_CRITERIA]);
    const [challengeA, challengeB] = challengeIds as [number, number];
    await pool.query(
      `UPDATE challenges
          SET title = CASE id WHEN $1 THEN 'Challenge A' WHEN $2 THEN 'Challenge B' END
        WHERE id = ANY($3::int[])`,
      [challengeA, challengeB, challengeIds],
    );
    const groupId = await mergeChallengesIntoOneGroup(challengeIds);
    await pool.query(`UPDATE queue_groups SET display_name = 'Shared challenges' WHERE id = $1`, [
      groupId,
    ]);
    const entryA = await createEntry(challengeA, null, "Shared project", "submitted", 8);
    const { rows: repoRows } = await pool.query<{ repo_id: number }>(
      `SELECT repo_id FROM queue_entries WHERE id = $1`,
      [entryA],
    );
    await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status) VALUES ($1, $2, 'completed')`,
      [challengeB, repoRows[0]!.repo_id],
    );

    const listed = await server.inject({
      method: "GET",
      url: "/api/queue/reviews",
      headers: asUser(admin),
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().reviews).toEqual([
      expect.objectContaining({
        entryId: entryA,
        challengeTitle: "Shared challenges",
        appliedChallenges: [
          { id: challengeA, title: "Challenge A" },
          { id: challengeB, title: "Challenge B" },
        ],
      }),
    ]);

    const filtered = await server.inject({
      method: "GET",
      url: `/api/queue/reviews?challengeId=${challengeB}`,
      headers: asUser(admin),
    });
    expect(filtered.statusCode).toBe(200);
    expect(filtered.json().reviews).toHaveLength(1);

    const detail = await server.inject({
      method: "GET",
      url: `/api/queue/reviews/${entryA}`,
      headers: asUser(admin),
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().challenge).toMatchObject({
      title: "Shared challenges",
      appliedChallenges: [
        { id: challengeA, title: "Challenge A" },
        { id: challengeB, title: "Challenge B" },
      ],
    });
  });

  it("opens the most recently updated review for a shared queue", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const { challengeIds } = await createEnterpriseChallenges(2, [SCALE_CRITERIA, SCALE_CRITERIA]);
    const [challengeA, challengeB] = challengeIds as [number, number];
    await mergeChallengesIntoOneGroup(challengeIds);

    const entryA = await createEntry(challengeA, null, "Shared project", "submitted", 3);
    const { rows: repoRows } = await pool.query<{ repo_id: number }>(
      `SELECT repo_id FROM queue_entries WHERE id = $1`,
      [entryA],
    );
    const entryB = await pool.query<{ id: number }>(
      `INSERT INTO queue_entries (challenge_id, repo_id, status)
       VALUES ($1, $2, 'completed') RETURNING id`,
      [challengeB, repoRows[0]!.repo_id],
    );
    await pool.query(
      `INSERT INTO attempt_review (attempt_id, scores, status)
       VALUES ($1, $2::jsonb, 'submitted')`,
      [entryB.rows[0]!.id, JSON.stringify({ score: 9 })],
    );

    const listed = await server.inject({
      method: "GET",
      url: "/api/queue/reviews",
      headers: asUser(admin),
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.headers["cache-control"]).toBe("private, no-store");
    expect(listed.json().reviews).toEqual([
      expect.objectContaining({ entryId: entryB.rows[0]!.id, nota: 9 }),
    ]);

    const detail = await server.inject({
      method: "GET",
      url: `/api/queue/reviews/${entryB.rows[0]!.id}`,
      headers: asUser(admin),
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.headers["cache-control"]).toBe("private, no-store");
    expect(detail.json().review.scores).toEqual({ score: 9 });
  });

  it("keeps a synthetic QUEUE_ADMIN inside the synthetic review graph", async () => {
    const server = await getApp();
    const fixtureAdmin = await createUserWithCapabilities([
      CAPABILITIES.QUEUE_ADMIN,
      CAPABILITIES.NOTIFICATIONS_SEND,
    ]);
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [fixtureAdmin]);

    const realChallenge = await createOwnedChallenge(await createUser(), "Real challenge");
    const realEntry = await createEntry(realChallenge, null, "Real team", "submitted", 8);

    const fixtureChallenge = await createOwnedChallenge(fixtureAdmin, "Synthetic challenge");
    await pool.query(`UPDATE challenges SET is_test_account = true WHERE id = $1`, [
      fixtureChallenge,
    ]);
    const fixtureEntry = await createEntry(fixtureChallenge, null, "Synthetic team", "draft", 4);
    const { rows: fixtureRepoRows } = await pool.query<{ repo_id: number }>(
      `SELECT repo_id FROM queue_entries WHERE id = $1`,
      [fixtureEntry],
    );
    const fixtureRepoId = fixtureRepoRows[0]?.repo_id;
    if (!fixtureRepoId) throw new Error("Expected synthetic review repo");
    const fixtureMember = await createUser();
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [fixtureMember]);
    await pool.query(`UPDATE repos SET is_test_account = true WHERE id = $1`, [fixtureRepoId]);
    await pool.query(`INSERT INTO submissions (repo_id, user_id) VALUES ($1, $2)`, [
      fixtureRepoId,
      fixtureMember,
    ]);

    const listed = await server.inject({
      method: "GET",
      url: "/api/queue/reviews",
      headers: asUser(fixtureAdmin),
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().reviews).toEqual([
      expect.objectContaining({ entryId: fixtureEntry, repoName: "Synthetic team" }),
    ]);
    expect(listed.body).not.toContain("Real team");

    const realChallengeList = await server.inject({
      method: "GET",
      url: `/api/queue/reviews?challengeId=${realChallenge}`,
      headers: asUser(fixtureAdmin),
    });
    expect(realChallengeList.statusCode).toBe(403);
    expect(realChallengeList.json().error.details.code).toBe("review_fixture_scope");

    const fixtureDetail = await server.inject({
      method: "GET",
      url: `/api/queue/reviews/${fixtureEntry}`,
      headers: asUser(fixtureAdmin),
    });
    expect(fixtureDetail.statusCode).toBe(200);
    expect(fixtureDetail.json().project.name).toBe("Synthetic team");
    expect(fixtureDetail.json().project.members.map((m: { id: number }) => m.id)).toEqual([
      fixtureMember,
    ]);

    const realDetail = await server.inject({
      method: "GET",
      url: `/api/queue/reviews/${realEntry}`,
      headers: asUser(fixtureAdmin),
    });
    expect(realDetail.statusCode).toBe(403);
    expect(realDetail.json().error.details.code).toBe("review_fixture_scope");

    const realPatch = await server.inject({
      method: "PATCH",
      url: `/api/queue/reviews/${realEntry}`,
      headers: asUser(fixtureAdmin),
      payload: { scores: { score: 1 } },
    });
    expect(realPatch.statusCode).toBe(403);
    expect(realPatch.json().error.details.code).toBe("review_fixture_scope");

    const realMessage = await server.inject({
      method: "POST",
      url: `/api/queue/reviews/${realEntry}/message`,
      headers: asUser(fixtureAdmin),
      payload: { message: "This must not reach a real team." },
    });
    expect(realMessage.statusCode).toBe(403);

    const fixtureMessage = await server.inject({
      method: "POST",
      url: `/api/queue/reviews/${fixtureEntry}/message`,
      headers: { ...asUser(fixtureAdmin), "idempotency-key": crypto.randomUUID() },
      payload: { message: "Synthetic callback" },
    });
    expect(fixtureMessage.statusCode).toBe(200);
    expect(fixtureMessage.json()).toEqual({ recipients: 1 });
    const fixtureOutbox = await pool.query<{ recipients: number }>(
      `SELECT count(DISTINCT user_id)::int AS recipients
         FROM notification_outbox
        WHERE user_id = $1 AND payload->>'template' = 'queue.message'`,
      [fixtureMember],
    );
    expect(fixtureOutbox.rows[0]?.recipients).toBe(1);
    const realOutbox = await pool.query(
      `SELECT 1 FROM notification_outbox WHERE payload->>'vars' LIKE '%real team%'`,
    );
    expect(realOutbox.rowCount).toBe(0);

    const exported = await server.inject({
      method: "GET",
      url: "/api/queue/reviews/export.csv",
      headers: asUser(fixtureAdmin),
    });
    expect(exported.statusCode).toBe(200);
    expect(exported.body).toContain("Synthetic team");
    expect(exported.body).not.toContain("Real team");

    const realExport = await server.inject({
      method: "GET",
      url: `/api/queue/reviews/export.csv?challengeId=${realChallenge}`,
      headers: asUser(fixtureAdmin),
    });
    expect(realExport.statusCode).toBe(403);

    // A real QUEUE_ADMIN remains global over real event data, while marked
    // fixtures stay out of the ordinary administrative view (H54).
    const realAdmin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const realAdminList = await server.inject({
      method: "GET",
      url: "/api/queue/reviews",
      headers: asUser(realAdmin),
    });
    expect(realAdminList.statusCode).toBe(200);
    expect(realAdminList.json().reviews).toEqual([
      expect.objectContaining({ entryId: realEntry, repoName: "Real team" }),
    ]);
  });

  it("scopes a sponsor rep to only their own enterprise's reviews, even unfiltered", async () => {
    const server = await getApp();
    const ownerA = await createUser();
    const ownerB = await createUser();
    const challengeA = await createOwnedChallenge(ownerA, "Challenge A");
    const challengeB = await createOwnedChallenge(ownerB, "Challenge B");
    await createEntry(challengeA, null, "Team A1", "submitted", 8);
    await createEntry(challengeB, null, "Team B1", "submitted", 5);

    const res = await server.inject({
      method: "GET",
      url: "/api/queue/reviews",
      headers: asUser(ownerA),
    });
    expect(res.statusCode).toBe(200);
    const { reviews } = res.json();
    expect(reviews).toHaveLength(1);
    expect(reviews[0].repoName).toBe("Team A1");

    // Explicitly asking for another sponsor's challenge 403s.
    const forbidden = await server.inject({
      method: "GET",
      url: `/api/queue/reviews?challengeId=${challengeB}`,
      headers: asUser(ownerA),
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it("403s a plain judge/participant with no admin or sponsor standing", async () => {
    const server = await getApp();
    const bystander = await createUser();
    const res = await server.inject({
      method: "GET",
      url: "/api/queue/reviews",
      headers: asUser(bystander),
    });
    expect(res.statusCode).toBe(403);
  });

  it("opens the detail with the panel questions, the answers and the team", async () => {
    const server = await getApp();
    const owner = await createUser();
    const challengeId = await createOwnedChallenge(owner, "Challenge A");
    const roomId = await createRoom("Room A");
    const entryId = await createEntry(challengeId, roomId, "Team A1", "draft", 7);
    const member = await createUser();
    const { rows: repoRows } = await pool.query(`SELECT repo_id FROM queue_entries WHERE id = $1`, [
      entryId,
    ]);
    await pool.query(`INSERT INTO submissions (repo_id, user_id) VALUES ($1, $2)`, [
      repoRows[0].repo_id,
      member,
    ]);

    const res = await server.inject({
      method: "GET",
      url: `/api/queue/reviews/${entryId}`,
      headers: asUser(owner),
    });
    expect(res.statusCode).toBe(200);
    const detail = res.json();
    expect(detail.challenge.criteria).toHaveLength(1);
    expect(detail.challenge.criteria[0].key).toBe("score");
    expect(detail.review).toMatchObject({ status: "draft", scores: { score: 7 } });
    expect(detail.project.name).toBe("Team A1");
    expect(detail.project.members.map((m: { id: number }) => m.id)).toContain(member);
    expect(detail.room.name).toBe("Room A");
  });

  it("403s the detail of another sponsor's challenge", async () => {
    const server = await getApp();
    const ownerA = await createUser();
    const ownerB = await createUser();
    await createOwnedChallenge(ownerA, "Challenge A");
    const challengeB = await createOwnedChallenge(ownerB, "Challenge B");
    const entryB = await createEntry(challengeB, null, "Team B1", "submitted", 5);

    const res = await server.inject({
      method: "GET",
      url: `/api/queue/reviews/${entryB}`,
      headers: asUser(ownerA),
    });
    expect(res.statusCode).toBe(403);
  });

  it("lets an in-scope caller correct an evaluation, versioned and audited", async () => {
    const server = await getApp();
    const owner = await createUser();
    const challengeId = await createOwnedChallenge(owner, "Challenge A");
    const entryId = await createEntry(challengeId, null, "Team A1", "submitted", 6);

    const res = await server.inject({
      method: "PATCH",
      url: `/api/queue/reviews/${entryId}`,
      headers: asUser(owner),
      payload: { scores: { score: 9 }, notes: "recount" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().scores).toEqual({ score: 9 });

    const versions = await pool.query(
      `SELECT changed_fields FROM attempt_review_versions WHERE attempt_id = $1`,
      [entryId],
    );
    expect(versions.rows[0].changed_fields).toEqual(
      expect.arrayContaining(["scores.score", "notes"]),
    );
    const auditRows = await pool.query(
      `SELECT action FROM audit_log WHERE entity_type = 'attempt_review' AND entity_id = $1`,
      [String(entryId)],
    );
    expect(auditRows.rows.map((r: { action: string }) => r.action)).toContain("review.update");

    // An answer outside the panel's type/range is rejected, same as in the room.
    const invalid = await server.inject({
      method: "PATCH",
      url: `/api/queue/reviews/${entryId}`,
      headers: asUser(owner),
      payload: { scores: { score: 99 } },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it("403s a correction on another sponsor's challenge", async () => {
    const server = await getApp();
    const ownerA = await createUser();
    const ownerB = await createUser();
    await createOwnedChallenge(ownerA, "Challenge A");
    const challengeB = await createOwnedChallenge(ownerB, "Challenge B");
    const entryB = await createEntry(challengeB, null, "Team B1", "draft", 5);

    const res = await server.inject({
      method: "PATCH",
      url: `/api/queue/reviews/${entryB}`,
      headers: asUser(ownerA),
      payload: { scores: { score: 1 } },
    });
    expect(res.statusCode).toBe(403);
    const untouched = await pool.query(`SELECT scores FROM attempt_review WHERE attempt_id = $1`, [
      entryB,
    ]);
    expect(untouched.rows[0].scores).toEqual({ score: 5 });
  });
});

describe("POST /api/queue/reviews/:entryId/message", () => {
  it("reaches every team member over the mandatory queue category and audits it", async () => {
    const server = await getApp();
    const owner = await createUserWithCapabilities([
      CAPABILITIES.QUEUE_ADMIN,
      CAPABILITIES.NOTIFICATIONS_SEND,
    ]);
    const challengeId = await createOwnedChallenge(await createUser(), "Challenge A");
    const entryId = await createEntry(challengeId, null, "Team A1", "draft", 4);
    const { rows: repoRows } = await pool.query(`SELECT repo_id FROM queue_entries WHERE id = $1`, [
      entryId,
    ]);
    const member = await createUser();
    await pool.query(`INSERT INTO submissions (repo_id, user_id) VALUES ($1, $2)`, [
      repoRows[0].repo_id,
      member,
    ]);
    // Opting out of queue notifications must NOT silence an operational call-back.
    await pool.query(
      `INSERT INTO notification_preferences (user_id, category, channel, enabled)
       VALUES ($1, 'queue', 'push', false)`,
      [member],
    );

    const res = await server.inject({
      method: "POST",
      url: `/api/queue/reviews/${entryId}/message`,
      headers: asUser(owner),
      payload: { message: "Come back to room 2, we have a question." },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ recipients: 1 });

    const outbox = await pool.query(
      `SELECT channel, payload FROM notification_outbox WHERE user_id = $1 AND category = 'queue'`,
      [member],
    );
    expect(outbox.rows.map((r: { channel: string }) => r.channel).sort()).toEqual([
      "email",
      "in_app",
      "push",
    ]);
    const inApp = outbox.rows.find((r: { channel: string }) => r.channel === "in_app");
    expect(inApp.payload.body).toContain("Come back to room 2");

    const auditRows = await pool.query(
      `SELECT action FROM audit_log WHERE entity_type = 'queue_entry' AND entity_id = $1`,
      [String(entryId)],
    );
    expect(auditRows.rows.map((r: { action: string }) => r.action)).toContain(
      "review.message_team",
    );
  });

  it("403s a caller without the comms capability, even one who can see the review", async () => {
    const server = await getApp();
    const owner = await createUser();
    const challengeId = await createOwnedChallenge(owner, "Challenge A");
    const entryId = await createEntry(challengeId, null, "Team A1", "draft", 4);

    const res = await server.inject({
      method: "POST",
      url: `/api/queue/reviews/${entryId}/message`,
      headers: asUser(owner),
      payload: { message: "hello" },
    });
    expect(res.statusCode).toBe(403);
    const outbox = await pool.query(`SELECT count(*)::int AS n FROM notification_outbox`);
    expect(outbox.rows[0].n).toBe(0);
  });
});

describe("GET /api/queue/reviews (confidentiality, exports)", () => {
  it("exports a CSV honoring the same scoping", async () => {
    const server = await getApp();
    const owner = await createUser();
    const challengeId = await createOwnedChallenge(owner, "Challenge A");
    await createEntry(challengeId, null, "Team A1", "submitted", 9);

    const res = await server.inject({
      method: "GET",
      url: "/api/queue/reviews/export.csv",
      headers: asUser(owner),
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.body).toContain("Team A1");
    expect(res.body).toContain("9");
  });
});

describe("GET /api/queue/reviews paging (H46)", () => {
  async function seed() {
    const owner = await createUser();
    const room = await createRoom("Paged room");
    const challenge = await createOwnedChallenge(owner, "Paged challenge");
    for (let i = 0; i < 5; i++) {
      await createEntry(challenge, i < 3 ? room : null, `Paged team ${i}`, "submitted", i);
    }
    return { room, owner };
  }

  it("answers without limit as before and with limit adds total over the same order", async () => {
    const server = await getApp();
    await seed();
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const get = (query: string) =>
      server.inject({ method: "GET", url: `/api/queue/reviews${query}`, headers: asUser(admin) });
    const unpaged = (await get("")).json();
    expect(Object.keys(unpaged)).toEqual(["reviews"]);
    expect(unpaged.reviews).toHaveLength(5);

    const seen: number[] = [];
    for (const offset of [0, 2, 4, 6]) {
      const page = (await get(`?limit=2&offset=${offset}`)).json();
      expect(page.total).toBe(5);
      seen.push(...page.reviews.map((r: { entryId: number }) => r.entryId));
    }
    expect(seen).toEqual(unpaged.reviews.map((r: { entryId: number }) => r.entryId));
  });

  it("counts the filtered set and keeps a sponsor inside their own challenges", async () => {
    const server = await getApp();
    const { room, owner } = await seed();
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const inRoom = await server.inject({
      method: "GET",
      url: `/api/queue/reviews?roomId=${room}&limit=2&offset=2`,
      headers: asUser(admin),
    });
    expect(inRoom.json().total).toBe(3);
    expect(inRoom.json().reviews).toHaveLength(1);

    const other = await createUser();
    await createOwnedChallenge(other, "Other sponsor");
    const own = await server.inject({
      method: "GET",
      url: "/api/queue/reviews?limit=2",
      headers: asUser(owner),
    });
    expect(own.json().total).toBe(5);
    const stranger = await server.inject({
      method: "GET",
      url: "/api/queue/reviews?limit=2",
      headers: asUser(other),
    });
    expect(stranger.json()).toMatchObject({ reviews: [], total: 0 });
  });

  it("rejects an oversized limit", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const res = await server.inject({
      method: "GET",
      url: "/api/queue/reviews?limit=500",
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("GET /api/queue/reviews filters, sort and counts (H46)", () => {
  type Row = { entryId: number; repoName: string; nota: number | null; status: string | null };

  async function seed() {
    const owner = await createUser();
    const other = await createUser();
    const roomA = await createRoom("Alpha room");
    const roomB = await createRoom("Beta room");
    const challengeA = await createOwnedChallenge(owner, "Arbol challenge");
    const challengeB = await createOwnedChallenge(other, "Bosque challenge");
    const judgeAna = await createUser({ name: "Ana" });
    const judgeLuis = await createUser({ name: "Luis" });
    const entries = {
      zeta: await createEntry(challengeA, roomA, "Zeta team", "submitted", 9),
      alfa: await createEntry(challengeA, roomB, "Alfa team", "draft", 3),
      medio: await createEntry(challengeB, roomA, "Medio team", "submitted", 6),
      vacio: await createEntry(challengeB, null, "Vacío team", "draft"),
    };
    await pool.query(`DELETE FROM attempt_review WHERE attempt_id = $1`, [entries.vacio]);
    for (const [entry, judge] of [
      [entries.zeta, judgeAna],
      [entries.alfa, judgeLuis],
      [entries.medio, judgeAna],
    ] as const) {
      await pool.query(
        `INSERT INTO attempt_review_versions (attempt_id, author_id, changed_fields, new)
         VALUES ($1, $2, '{scores}', '{}'::jsonb)`,
        [entry, judge],
      );
    }
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    return { owner, roomA, challengeA, challengeB, judgeAna, judgeLuis, admin, entries };
  }

  async function list(admin: number, query: string) {
    const server = await getApp();
    const res = await server.inject({
      method: "GET",
      url: `/api/queue/reviews?${query}`,
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(200);
    return res.json() as {
      reviews: Row[];
      total: number;
      counts: { submitted: number; draft: number; none: number };
    };
  }
  const names = (rows: Row[]) => rows.map((r) => r.repoName);

  it("filters by queue, challenge, room, judge, status and search", async () => {
    const { admin, roomA, challengeA, challengeB, judgeAna, judgeLuis } = await seed();
    const groupB = await queueGroupOf(challengeB);

    expect(names((await list(admin, `queueGroupId=${groupB}&limit=10`)).reviews).sort()).toEqual([
      "Medio team",
      "Vacío team",
    ]);
    expect(names((await list(admin, `challengeId=${challengeA}&limit=10`)).reviews)).toEqual([
      "Alfa team",
      "Zeta team",
    ]);
    expect(names((await list(admin, `roomId=${roomA}&limit=10`)).reviews)).toEqual([
      "Zeta team",
      "Medio team",
    ]);
    expect(names((await list(admin, `judgeId=${judgeAna}&limit=10`)).reviews)).toEqual([
      "Zeta team",
      "Medio team",
    ]);
    expect(names((await list(admin, `judgeId=${judgeLuis}&limit=10`)).reviews)).toEqual([
      "Alfa team",
    ]);
    expect(names((await list(admin, `status=none&limit=10`)).reviews)).toEqual(["Vacío team"]);
    expect(names((await list(admin, `status=submitted&limit=10`)).reviews)).toEqual([
      "Zeta team",
      "Medio team",
    ]);
    expect(names((await list(admin, `q=%C3%81rbol&limit=10`)).reviews)).toEqual([
      "Alfa team",
      "Zeta team",
    ]);
    expect(names((await list(admin, `q=BETA&limit=10`)).reviews)).toEqual(["Alfa team"]);
    expect(names((await list(admin, `q=luis&limit=10`)).reviews)).toEqual(["Alfa team"]);
    expect(names((await list(admin, `q=vacio+team&limit=10`)).reviews)).toEqual(["Vacío team"]);
    expect(
      (await list(admin, `q=team&roomId=${roomA}&status=submitted&judgeId=${judgeAna}&limit=10`))
        .total,
    ).toBe(2);
  });

  it("counts statuses over every filter except status, across the full universe", async () => {
    const { admin, challengeB } = await seed();
    const all = await list(admin, "limit=1");
    expect(all.total).toBe(4);
    expect(all.counts).toEqual({ submitted: 2, draft: 1, none: 1 });

    const filtered = await list(admin, `status=draft&limit=1&challengeId=${challengeB}`);
    expect(filtered.total).toBe(0);
    expect(filtered.counts).toEqual({ submitted: 1, draft: 0, none: 1 });
  });

  it("sorts by every key, descending too, with nulls lowest and a stable tiebreak", async () => {
    const { admin } = await seed();
    const order = async (sort: string) =>
      names((await list(admin, `sort=${encodeURIComponent(sort)}&limit=10`)).reviews);
    expect(await order("project:asc")).toEqual([
      "Alfa team",
      "Medio team",
      "Vacío team",
      "Zeta team",
    ]);
    expect(await order("project:desc")).toEqual([
      "Zeta team",
      "Vacío team",
      "Medio team",
      "Alfa team",
    ]);
    expect(await order("nota:asc")).toEqual(["Vacío team", "Alfa team", "Medio team", "Zeta team"]);
    expect(await order("nota:desc")).toEqual([
      "Zeta team",
      "Medio team",
      "Alfa team",
      "Vacío team",
    ]);
    expect(await order("room:asc")).toEqual(["Vacío team", "Zeta team", "Medio team", "Alfa team"]);
    expect(await order("status:desc")).toEqual([
      "Zeta team",
      "Medio team",
      "Alfa team",
      "Vacío team",
    ]);
    expect(await order("challenge:desc,project:asc")).toEqual([
      "Medio team",
      "Vacío team",
      "Alfa team",
      "Zeta team",
    ]);
  });

  it("pages a sorted, filtered list completely and without overlap", async () => {
    const { admin } = await seed();
    const seen: number[] = [];
    for (const offset of [0, 1, 2, 3]) {
      const page = await list(admin, `sort=nota:desc&limit=1&offset=${offset}`);
      expect(page.total).toBe(4);
      seen.push(...page.reviews.map((r) => r.entryId));
    }
    expect(new Set(seen).size).toBe(4);
    const full = await list(admin, "sort=nota:desc");
    expect(seen).toEqual(full.reviews.map((r) => r.entryId));
  });

  it("rejects an unknown sort key", async () => {
    const { admin } = await seed();
    const server = await getApp();
    const res = await server.inject({
      method: "GET",
      url: "/api/queue/reviews?sort=judges:asc",
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(400);
  });

  it("keeps a sponsor inside their own challenges when filtering and searching", async () => {
    const { owner } = await seed();
    const own = await list(owner, "q=team&limit=10");
    expect(names(own.reviews)).toEqual(["Alfa team", "Zeta team"]);
    expect(own.counts).toEqual({ submitted: 1, draft: 1, none: 0 });
  });

  it("exports the same filters and sort as the list, unpaged", async () => {
    const { admin, judgeAna } = await seed();
    const server = await getApp();
    const res = await server.inject({
      method: "GET",
      url: `/api/queue/reviews/export.csv?judgeId=${judgeAna}&sort=project:desc`,
      headers: asUser(admin),
    });
    const lines = res.body.trim().split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("Zeta team");
    expect(lines[2]).toContain("Medio team");
  });

  it("lists the filter choices of the caller's scope", async () => {
    const { admin, owner, roomA, challengeA, judgeAna, judgeLuis } = await seed();
    const server = await getApp();
    const facets = async (user: number) =>
      (
        await server.inject({
          method: "GET",
          url: "/api/queue/reviews/facets",
          headers: asUser(user),
        })
      ).json();
    const all = await facets(admin);
    expect(all.rooms.map((r: { name: string }) => r.name)).toEqual(["Alpha room", "Beta room"]);
    expect(all.challenges).toHaveLength(2);
    expect(all.queues).toHaveLength(2);
    expect(all.judges.map((j: { id: number }) => j.id).sort()).toEqual(
      [judgeAna, judgeLuis].sort(),
    );
    const own = await facets(owner);
    expect(own.challenges.map((c: { id: number }) => c.id)).toEqual([challengeA]);
    expect(own.rooms.map((r: { id: number }) => r.id).sort()).toContain(roomA);
    expect(own.judges.map((j: { id: number }) => j.id).sort()).toEqual(
      [judgeAna, judgeLuis].sort(),
    );
  });

  it("finds a search match that sits beyond the first page", async () => {
    const { admin, challengeA } = await seed();
    for (let i = 0; i < 12; i++) {
      await createEntry(challengeA, null, `Filler ${String(i).padStart(2, "0")}`, "draft", 1);
    }
    await createEntry(challengeA, null, "Zzz Ñandú needle", "submitted", 2);
    const unfiltered = await list(admin, "limit=5");
    expect(unfiltered.reviews.map((r) => r.repoName)).not.toContain("Zzz Ñandú needle");
    const found = await list(admin, "limit=5&q=nandu+NEEDLE");
    expect(names(found.reviews)).toEqual(["Zzz Ñandú needle"]);
    expect(found.total).toBe(1);
    expect(found.counts).toEqual({ submitted: 1, draft: 0, none: 0 });
  });
});
