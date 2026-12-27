import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  assignQueueGroupToRoom,
  broadcastCount,
  createChallenge,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  judgingStartsIn,
  mergeChallengesIntoOneGroup,
} from "./fixtures.js";

/** H38-H42 */

const getApp = useTestApp();
let app: App;
let operatorId: number;

beforeEach(async () => {
  app = await getApp();
  const { pool } = await import("../../src/db/pool.js");
  await pool.query(`UPDATE queue_settings SET schedule_end_at = NULL WHERE id = 1`);
  await judgingStartsIn(-60);
  operatorId = await createUserWithCapabilities([CAPABILITIES.QUEUE_OPERATE]);
});

describe("evaluated teams of a room (H36, H37)", () => {
  it("lists the unsubmitted evaluations first, then the latest, and never on the TV", async () => {
    const challengeId = await createChallenge();
    const roomId = await createRoom();
    const otherRoom = await createRoom();
    await assignChallengeToRoom(roomId, challengeId);
    await assignChallengeToRoom(otherRoom, challengeId);
    const { pool } = await import("../../src/db/pool.js");
    const finished = async (minutesAgo: number, review: string | null, room = roomId) => {
      const { repoId } = await createRepoWithTeam();
      const { rows } = await pool.query(
        `INSERT INTO queue_entries (challenge_id, repo_id, status, assigned_room_id, completed_at)
         VALUES ($1, $2, 'completed', $3, now() - make_interval(mins => $4)) RETURNING id`,
        [challengeId, repoId, room, minutesAgo],
      );
      if (review)
        await pool.query(
          `INSERT INTO attempt_review (attempt_id, scores, status) VALUES ($1, '{}', $2)`,
          [rows[0].id, review],
        );
      return rows[0].id;
    };
    const older = await finished(30, "submitted");
    const draft = await finished(40, "draft");
    const latest = await finished(5, "submitted");
    await pool.query(
      `INSERT INTO judging_sheets (attempt_id, judge_id, scores) VALUES ($1, $2, '{"score": 7}')`,
      [draft, operatorId],
    );
    const untouched = await finished(20, null);
    await finished(1, "draft", otherRoom);

    const view = await app.inject({
      method: "GET",
      url: `/api/queue/rooms/${roomId}/view`,
      headers: asUser(operatorId),
    });
    expect(
      view
        .json()
        .evaluated.map((e: { id: number; review_status: string | null }) => [
          e.id,
          e.review_status,
        ]),
    ).toEqual([
      [untouched, null],
      [draft, "draft"],
      [latest, "submitted"],
      [older, "submitted"],
    ]);
    expect(view.json().evaluated[1]).toMatchObject({
      scores: { score: 7 },
      repo_members: [expect.objectContaining({ source: "native" })],
    });
    const tv = await app.inject({ method: "GET", url: "/api/tv/rooms" });
    expect(tv.body).not.toContain("evaluated");
    expect(tv.body).not.toContain("review_status");
  });
});

describe("challenge progress (H40)", () => {
  it("counts entries by status", async () => {
    const challengeId = await createChallenge();
    const { pool } = await import("../../src/db/pool.js");
    const statuses = ["waiting", "waiting", "called", "presenting", "completed", "disqualified"];
    for (const status of statuses) {
      const { repoId } = await createRepoWithTeam();
      await pool.query(
        `INSERT INTO queue_entries (challenge_id, repo_id, status, position) VALUES ($1, $2, $3, 1)`,
        [challengeId, repoId, status],
      );
    }

    const res = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/progress`,
      headers: asUser(operatorId),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.waiting).toBe(2);
    expect(body.called).toBe(1);
    expect(body.inProgress).toBe(1);
    expect(body.evaluated).toBe(1);
    expect(body.disqualified).toBe(1);
  });

  it("lets a sponsor rep view progress for their own challenge without capabilities, but not others' (H46)", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const owner = await createUser();
    const enterprise = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
      `Ent ${crypto.randomUUID()}`,
    ]);
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
      enterprise.rows[0].id,
      owner,
    ]);
    const challenge = await pool.query(
      `INSERT INTO challenges (enterprise_id, title) VALUES ($1, $2) RETURNING id`,
      [enterprise.rows[0].id, "Sponsor Challenge"],
    );
    const challengeId = challenge.rows[0].id;

    const rep = await createUser();
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
      enterprise.rows[0].id,
      rep,
    ]);

    const res = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/progress`,
      headers: asUser(rep),
    });
    expect(res.statusCode).toBe(200);

    const otherChallengeId = await createChallenge();
    const forbidden = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${otherChallengeId}/progress`,
      headers: asUser(rep),
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it("keeps synthetic challenge progress functional when the caller carries the same marker", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const syntheticOperator = await createUserWithCapabilities([CAPABILITIES.QUEUE_OPERATE]);
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [syntheticOperator]);
    const challengeId = await createChallenge({ title: "Synthetic progress" });
    await pool.query(`UPDATE challenges SET is_test_account = true WHERE id = $1`, [challengeId]);
    await pool.query(
      `UPDATE users u
          SET is_test_account = true
         FROM sponsors s
        WHERE s.user_id = u.id
          AND s.enterprise_id = (SELECT enterprise_id FROM challenges WHERE id = $1)`,
      [challengeId],
    );
    const { repoId, memberIds } = await createRepoWithTeam(undefined, "Synthetic team");
    await pool.query(`UPDATE repos SET is_test_account = true WHERE id = $1`, [repoId]);
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = ANY($1::int[])`, [
      memberIds,
    ]);
    await enqueueRepo(challengeId, repoId, 1);

    const res = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/progress`,
      headers: asUser(syntheticOperator),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ challengeId, waiting: 1 });
  });

  it("fails closed when a challenge is ungrouped or its group is mixed", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const ungroupedChallengeId = await createChallenge({ title: "Ungrouped challenge" });
    const { repoId } = await createRepoWithTeam();
    const entryId = await enqueueRepo(ungroupedChallengeId, repoId, 1);
    await pool.query(`DELETE FROM queue_group_challenges WHERE challenge_id = $1`, [
      ungroupedChallengeId,
    ]);
    const ungrouped = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${ungroupedChallengeId}/progress`,
      headers: asUser(operatorId),
    });
    expect(ungrouped.statusCode).toBe(409);
    const ungroupedEntry = await app.inject({
      method: "GET",
      url: `/api/queue/entries/${entryId}/history`,
      headers: asUser(operatorId),
    });
    expect(ungroupedEntry.statusCode).toBe(409);

    const { challengeIds } = await createEnterpriseChallenges(2);
    await pool.query(`UPDATE challenges SET is_test_account = true WHERE id = $1`, [
      challengeIds[1],
    ]);
    await pool.query(
      `UPDATE users u
          SET is_test_account = true
         FROM sponsors s
        WHERE s.user_id = u.id
          AND s.enterprise_id = (SELECT enterprise_id FROM challenges WHERE id = $1)`,
      [challengeIds[1]],
    );
    await mergeChallengesIntoOneGroup(challengeIds);
    const mixed = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeIds[0]}/progress`,
      headers: asUser(operatorId),
    });
    expect(mixed.statusCode).toBe(409);
  });
});

describe("room view (H41)", () => {
  it("returns presenting/called/next for a room; /api/tv/rooms is public", async () => {
    const challengeId = await createChallenge();
    const roomId = await createRoom({ maxInWaitingArea: 2 });
    await assignChallengeToRoom(roomId, challengeId);
    const { pool } = await import("../../src/db/pool.js");

    const mk = async (status: string, position: number, room: number | null) => {
      const { repoId } = await createRepoWithTeam();
      await pool.query(
        `INSERT INTO queue_entries (challenge_id, repo_id, status, position, assigned_room_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [challengeId, repoId, status, position, room],
      );
      return repoId;
    };
    await mk("presenting", 0, roomId);
    await mk("called", 1, roomId);
    await mk("waiting", 2, null);
    await mk("waiting", 3, null);

    const res = await app.inject({
      method: "GET",
      url: `/api/queue/rooms/${roomId}/view`,
      headers: asUser(operatorId),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.active.status).toBe("presenting");
    expect(body.called).toHaveLength(1);
    expect(body.next).toHaveLength(2);

    const bulk = await app.inject({
      method: "GET",
      url: "/api/queue/rooms/views",
      headers: asUser(operatorId),
    });
    expect(bulk.statusCode).toBe(200);
    const { evaluated, scorer, ...shared } = body;
    expect(evaluated).toEqual([]);
    expect(scorer).toBeNull();
    expect(bulk.json()).toEqual([shared]);
    expect(
      (await app.inject({ method: "GET", url: "/api/queue/rooms/views" })).statusCode,
    ).toBeGreaterThanOrEqual(401);

    const tv = await app.inject({ method: "GET", url: "/api/tv/rooms" }); // No auth.
    expect(tv.statusCode).toBe(200);
    expect(tv.json()).toHaveLength(1);
    expect(tv.json()[0].active.status).toBe("presenting");
  });

  it("numbers the called teams first, then the queue, on every staff view (H29, H41)", async () => {
    const { roomView, queueGroupQueue } = await import("../../src/modules/queue/reads.js");
    const challengeId = await createChallenge();
    const roomId = await createRoom({ maxInWaitingArea: 2 });
    await assignChallengeToRoom(roomId, challengeId);
    const { pool } = await import("../../src/db/pool.js");
    // The backfill trigger gives every challenge its own 1:1 queue_group.
    const challengeGroupId = (
      await pool.query(
        `SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1`,
        [challengeId],
      )
    ).rows[0].queue_group_id as number;

    const mk = async (status: string, position: number, room: number | null) => {
      const { repoId } = await createRepoWithTeam();
      await pool.query(
        `INSERT INTO queue_entries (challenge_id, repo_id, status, position, assigned_room_id, called_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [challengeId, repoId, status, position, room, status === "called" ? new Date() : null],
      );
      return repoId;
    };
    // H30 skip: a busy team stays waiting at a lower position while the next
    // eligible team is called without moving its own position — so `called`
    // ends up interleaved between two `waiting` rows, not front-loaded.
    const waitingLow = await mk("waiting", 1, null);
    const called = await mk("called", 2, roomId);
    const waitingHigh = await mk("waiting", 3, null);

    const view = await roomView(roomId);
    expect(view.called).toHaveLength(1);
    expect(view.called[0]?.position).toBe(1);
    expect(view.firstWaitingPosition).toBe(2);
    expect(view.next.map((e: { repo_id: number; position: number | null }) => e.position)).toEqual([
      2, 3,
    ]);
    expect(view.next.map((e: { repo_id: number }) => e.repo_id)).toEqual([waitingLow, waitingHigh]);

    const group = await queueGroupQueue(challengeGroupId);
    const byRepo = new Map(
      group.entries.map((e: { repo_id: number; position: number | null }) => [
        e.repo_id,
        e.position,
      ]),
    );
    expect(group.firstWaitingPosition).toBe(2);
    expect(byRepo.get(called)).toBe(1);
    expect(byRepo.get(waitingLow)).toBe(2);
    expect(byRepo.get(waitingHigh)).toBe(3);
  });
});

describe("repo challenges list (staff team search)", () => {
  it("shows the same position as every other surface, also once called (H29)", async () => {
    const { repoChallenges } = await import("../../src/modules/queue/reads.js");
    const challengeId = await createChallenge();
    const roomId = await createRoom({ maxInWaitingArea: 0 });
    await assignChallengeToRoom(roomId, challengeId);
    const { pool } = await import("../../src/db/pool.js");

    const { repoId: busy } = await createRepoWithTeam();
    const { repoId: aheadOfCalled } = await createRepoWithTeam();
    const { repoId: behindCalled } = await createRepoWithTeam();
    await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, position, assigned_room_id, called_at)
       VALUES ($1, $2, 'called', 2, $3, now())`,
      [challengeId, aheadOfCalled, roomId],
    );
    await enqueueRepo(challengeId, busy, 1);
    const behindId = await enqueueRepo(challengeId, behindCalled, 3);

    const rows = await repoChallenges(behindCalled);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      entry_id: behindId,
      status: "waiting",
      position: 3,
      eta_minutes: 20,
    });
    expect((await repoChallenges(aheadOfCalled))[0]).toMatchObject({
      status: "called",
      position: 1,
      eta_minutes: null,
    });
  });
});

describe("participant view (H38)", () => {
  it("returns an empty queue for a participant whose repo has no active queue entries", async () => {
    const me = await createUser();
    await createRepoWithTeam([me]);

    const res = await app.inject({ method: "GET", url: "/api/queue/me", headers: asUser(me) });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  it("returns an empty queue for a participant who is not linked to any repo", async () => {
    const me = await createUser();

    const res = await app.inject({ method: "GET", url: "/api/queue/me", headers: asUser(me) });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  it("shows status, position and ETA for each challenge of my repos", async () => {
    const me = await createUser();
    const challengeId = await createChallenge();
    const roomId = await createRoom({ maxInWaitingArea: 0 });
    await assignChallengeToRoom(roomId, challengeId);

    const { repoId: ahead } = await createRepoWithTeam();
    await enqueueRepo(challengeId, ahead, 1);
    const { repoId: mine } = await createRepoWithTeam([me]);
    await enqueueRepo(challengeId, mine, 2);

    const res = await app.inject({ method: "GET", url: "/api/queue/me", headers: asUser(me) });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toHaveLength(1);
    expect(body[0].status).toBe("waiting");
    expect(body[0].position).toBe(2); // one team ahead
    expect(body[0].etaMinutes).toBe(10); // The free room calls the team ahead now, this one a slot later.
    expect(res.statusCode).toBe(200);

    const anon = await app.inject({ method: "GET", url: "/api/queue/me" });
    expect(anon.statusCode).toBe(401);
  });

  it("collapses a shared queue to one project row for participants", async () => {
    const me = await createUser();
    const { challengeIds } = await createEnterpriseChallenges(2);
    const roomId = await createRoom();
    const groupId = await mergeChallengesIntoOneGroup(challengeIds);
    await assignQueueGroupToRoom(roomId, groupId);
    const { repoId } = await createRepoWithTeam([me], "Shared project");
    await enqueueRepo(challengeIds[0]!, repoId, 1);
    await enqueueRepo(challengeIds[1]!, repoId, 2);

    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE queue_groups SET display_name = 'Shared queue' WHERE id = $1`, [
      groupId,
    ]);
    const res = await app.inject({ method: "GET", url: "/api/queue/me", headers: asUser(me) });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([
      expect.objectContaining({ repoId, challengeTitle: "Shared queue" }),
    ]);
    expect(res.json()).toHaveLength(1);
  });

  it("keeps one row for each separate queue", async () => {
    const me = await createUser();
    const challengeA = await createChallenge({ title: "Queue A" });
    const challengeB = await createChallenge({ title: "Queue B" });
    const roomA = await createRoom();
    const roomB = await createRoom();
    await assignChallengeToRoom(roomA, challengeA);
    await assignChallengeToRoom(roomB, challengeB);
    const { repoId } = await createRepoWithTeam([me], "Project in two queues");
    await enqueueRepo(challengeA, repoId, 1);
    await enqueueRepo(challengeB, repoId, 2);

    const res = await app.inject({ method: "GET", url: "/api/queue/me", headers: asUser(me) });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveLength(2);
    expect(res.json().every((entry: { repoId: number }) => entry.repoId === repoId)).toBe(true);
  });

  it("keeps queue and room reads available for the native active roster", async () => {
    const member = await createUser({ email: "secondary-linked@test.local" });
    const challengeId = await createChallenge();
    const roomId = await createRoom();
    await assignChallengeToRoom(roomId, challengeId);
    const { pool } = await import("../../src/db/pool.js");
    const repo = await pool.query(`INSERT INTO repos (name) VALUES ('Native roster') RETURNING id`);
    const repoId = repo.rows[0].id;
    await pool.query(`INSERT INTO submissions(repo_id,user_id,status) VALUES($1,$2,'active')`, [
      repoId,
      member,
    ]);
    await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, position, assigned_room_id)
       VALUES ($1, $2, 'presenting', 1, $3)`,
      [challengeId, repoId, roomId],
    );

    const mine = await app.inject({ method: "GET", url: "/api/queue/me", headers: asUser(member) });
    expect(mine.statusCode).toBe(200);
    expect(mine.json()).toMatchObject([{ repoId, challengeId, status: "presenting" }]);

    const room = await app.inject({
      method: "GET",
      url: `/api/queue/rooms/${roomId}/view`,
      headers: asUser(operatorId),
    });
    expect(room.statusCode).toBe(200);
    expect(room.json().active.repo_members).toEqual(
      expect.arrayContaining([expect.objectContaining({ userId: member })]),
    );
  });

  it("keeps participant queue repos, challenges and rooms inside the user's fixture marker", async () => {
    const { hasMyQueueItems, myQueueStatus } = await import("../../src/modules/queue/reads.js");
    const { pool } = await import("../../src/db/pool.js");
    const realUser = await createUser({ email: "real-queue-boundary@test.local" });
    const syntheticUser = await createUser({ email: "synthetic-queue-boundary@test.local" });
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [syntheticUser]);

    const realChallengeId = await createChallenge({ title: "Real queue boundary" });
    const syntheticChallengeId = await createChallenge({ title: "Synthetic queue boundary" });
    await pool.query(`UPDATE challenges SET is_test_account = true WHERE id = $1`, [
      syntheticChallengeId,
    ]);
    await pool.query(
      `UPDATE users u
          SET is_test_account = true
         FROM sponsors s
        WHERE s.user_id = u.id
          AND s.enterprise_id = (SELECT enterprise_id FROM challenges WHERE id = $1)`,
      [syntheticChallengeId],
    );
    const realRoomId = await createRoom({ name: "Real queue room" });
    const syntheticRoomId = await createRoom({ name: "Synthetic queue room" });
    await assignChallengeToRoom(realRoomId, realChallengeId);
    await assignChallengeToRoom(syntheticRoomId, syntheticChallengeId);

    const publicTv = await app.inject({ method: "GET", url: "/api/tv/rooms" });
    expect(publicTv.statusCode).toBe(200);
    expect(publicTv.json().map((view: { room: { id: number } }) => view.room.id)).not.toContain(
      syntheticRoomId,
    );

    const { repoId: realRepoId } = await createRepoWithTeam([realUser], "Real queue project");
    const { repoId: syntheticRepoId } = await createRepoWithTeam(
      [syntheticUser],
      "Synthetic queue project",
    );
    await pool.query(`UPDATE repos SET is_test_account = true WHERE id = $1`, [syntheticRepoId]);

    // Deliberately cross-link both users to the other marker's project. A
    // participant read must follow the persisted marker, not membership alone.
    await pool.query(
      `INSERT INTO submissions (repo_id, user_id, status)
       VALUES ($1, $2, 'active'), ($3, $4, 'active')`,
      [realRepoId, syntheticUser, syntheticRepoId, realUser],
    );
    const realEntryId = await enqueueRepo(realChallengeId, realRepoId, 2);
    const syntheticEntryId = await enqueueRepo(syntheticChallengeId, syntheticRepoId, 2);

    // Also seed entries whose repository and challenge markers disagree. Both
    // sides of the mismatch are outside the authenticated user's queue.
    await enqueueRepo(syntheticChallengeId, realRepoId, 1);
    await enqueueRepo(realChallengeId, syntheticRepoId, 1);

    const realQueue = await myQueueStatus(realUser);
    expect(realQueue).toHaveLength(1);
    expect(realQueue[0]).toMatchObject({
      entryId: realEntryId,
      challengeId: realChallengeId,
      repoId: realRepoId,
      position: 1,
      rooms: [expect.objectContaining({ id: realRoomId })],
    });
    expect(realQueue.map((entry) => entry.challengeId)).toEqual([realChallengeId]);
    expect(await hasMyQueueItems(realUser)).toBe(true);

    const syntheticQueue = await myQueueStatus(syntheticUser);
    expect(syntheticQueue).toHaveLength(1);
    expect(syntheticQueue[0]).toMatchObject({
      entryId: syntheticEntryId,
      challengeId: syntheticChallengeId,
      repoId: syntheticRepoId,
      position: 1,
      rooms: [expect.objectContaining({ id: syntheticRoomId })],
    });
    expect(syntheticQueue.map((entry) => entry.challengeId)).toEqual([syntheticChallengeId]);
    expect(await hasMyQueueItems(syntheticUser)).toBe(true);

    const realForeignOnly = await createUser({ email: "real-foreign-queue@test.local" });
    const syntheticForeignOnly = await createUser({ email: "synthetic-foreign-queue@test.local" });
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [
      syntheticForeignOnly,
    ]);
    await pool.query(
      `INSERT INTO submissions (repo_id, user_id, status)
       VALUES ($1, $2, 'active'), ($3, $4, 'active')`,
      [syntheticRepoId, realForeignOnly, realRepoId, syntheticForeignOnly],
    );
    expect(await myQueueStatus(realForeignOnly)).toEqual([]);
    expect(await hasMyQueueItems(realForeignOnly)).toBe(false);
    expect(await myQueueStatus(syntheticForeignOnly)).toEqual([]);
    expect(await hasMyQueueItems(syntheticForeignOnly)).toBe(false);
  });

  it("fails closed when a queue group mixes real and synthetic challenges", async () => {
    const { hasMyQueueItems, myQueueStatus } = await import("../../src/modules/queue/reads.js");
    const { pool } = await import("../../src/db/pool.js");
    const realUser = await createUser({ email: "real-mixed-queue@test.local" });
    const syntheticUser = await createUser({ email: "synthetic-mixed-queue@test.local" });
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [syntheticUser]);
    const { challengeIds } = await createEnterpriseChallenges(2);
    const realChallengeId = challengeIds[0]!;
    const syntheticChallengeId = challengeIds[1]!;
    await pool.query(`UPDATE challenges SET is_test_account = true WHERE id = $1`, [
      syntheticChallengeId,
    ]);
    const groupId = await mergeChallengesIntoOneGroup(challengeIds);
    const roomId = await createRoom({ name: "Mixed marker queue room" });
    await assignQueueGroupToRoom(roomId, groupId);
    const { repoId: realRepoId } = await createRepoWithTeam([realUser]);
    const { repoId: syntheticRepoId } = await createRepoWithTeam([syntheticUser]);
    await pool.query(`UPDATE repos SET is_test_account = true WHERE id = $1`, [syntheticRepoId]);
    await enqueueRepo(realChallengeId, realRepoId, 1);
    await enqueueRepo(syntheticChallengeId, syntheticRepoId, 2);

    // A mixed group is not a valid real or synthetic queue boundary. It must
    // not leak its shared ordering or room projection to either participant.
    expect(await myQueueStatus(realUser)).toEqual([]);
    expect(await hasMyQueueItems(realUser)).toBe(false);
    expect(await myQueueStatus(syntheticUser)).toEqual([]);
    expect(await hasMyQueueItems(syntheticUser)).toBe(false);
  });

  it("lists every room judging a multi-room challenge while waiting, and only the called room once called", async () => {
    const me = await createUser();
    const challengeId = await createChallenge();
    const roomA = await createRoom({ name: "Room A" });
    const roomB = await createRoom({ name: "Room B" });
    await assignChallengeToRoom(roomA, challengeId);
    await assignChallengeToRoom(roomB, challengeId);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE rooms SET location = 'Building 1, 2nd floor' WHERE id = $1`, [roomA]);

    const { repoId: mine } = await createRepoWithTeam([me]);
    await enqueueRepo(challengeId, mine, 1);

    const waiting = await app.inject({ method: "GET", url: "/api/queue/me", headers: asUser(me) });
    expect(waiting.statusCode).toBe(200);
    const waitingEntry = waiting.json()[0];
    expect(waitingEntry.room).toBeNull();
    expect(waitingEntry.rooms).toEqual(
      expect.arrayContaining([
        {
          id: roomA,
          name: "Room A",
          name_i18n: null,
          location: "Building 1, 2nd floor",
          location_i18n: null,
        },
        { id: roomB, name: "Room B", name_i18n: null, location: null, location_i18n: null },
      ]),
    );

    const callRes = await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomA}/call-next`,
      headers: asUser(operatorId),
      payload: {},
    });
    expect(callRes.statusCode).toBe(200);

    const called = await app.inject({ method: "GET", url: "/api/queue/me", headers: asUser(me) });
    expect(called.statusCode).toBe(200);
    const calledEntry = called.json()[0];
    // Once called, the human-readable room name/location is the concrete one
    // the team was actually assigned to (H38) — not an opaque room id.
    expect(calledEntry.room).toEqual({
      id: roomA,
      name: "Room A",
      name_i18n: null,
      location: "Building 1, 2nd floor",
      location_i18n: null,
    });
  });
});

describe("pace (H39)", () => {
  it("flags insufficient time when desired pace does not fit the remaining schedule", async () => {
    const challengeId = await createChallenge();
    const roomId = await createRoom();
    await assignChallengeToRoom(roomId, challengeId);
    for (let i = 1; i <= 6; i++) {
      const { repoId } = await createRepoWithTeam();
      await enqueueRepo(challengeId, repoId, i);
    }
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE queue_settings SET schedule_end_at = now() + interval '30 minutes' WHERE id = 1`,
    );

    const res = await app.inject({
      method: "GET",
      url: `/api/queue/rooms/${roomId}/pace`,
      headers: asUser(operatorId),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.pendingCount).toBe(6);
    expect(body.requiredMinutes).toBe(60);
    expect(body.insufficientTime).toBe(true);
    expect(body.suggestedMinutesPerTeam).toBeLessThan(10);

    await pool.query(
      `UPDATE queue_settings SET schedule_end_at = now() + interval '10 hours' WHERE id = 1`,
    );
    const ok = await app.inject({
      method: "GET",
      url: `/api/queue/rooms/${roomId}/pace`,
      headers: asUser(operatorId),
    });
    expect(ok.json().insufficientTime).toBe(false);
  });
});

describe("called-too-long threshold (H34, #203)", () => {
  it("exposes a configurable threshold via queue settings and room pace, not a hardcoded fallback", async () => {
    const challengeId = await createChallenge();
    const roomId = await createRoom();
    await assignChallengeToRoom(roomId, challengeId);

    const defaultPace = await app.inject({
      method: "GET",
      url: `/api/queue/rooms/${roomId}/pace`,
      headers: asUser(operatorId),
    });
    expect(defaultPace.json().calledTooLongThresholdMinutes).toBe(10); // Migration default.

    const adminId = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const patch = await app.inject({
      method: "PATCH",
      url: "/api/queue/settings",
      headers: asUser(adminId),
      payload: { calledTooLongThresholdMinutes: 25 },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().called_too_long_threshold_minutes).toBe(25);

    const settings = await app.inject({
      method: "GET",
      url: "/api/queue/settings",
      headers: asUser(operatorId),
    });
    expect(settings.json().called_too_long_threshold_minutes).toBe(25);

    const pace = await app.inject({
      method: "GET",
      url: `/api/queue/rooms/${roomId}/pace`,
      headers: asUser(operatorId),
    });
    // Reflects the operator-configured value, not the old max(10, 2x desired) formula.
    expect(pace.json().calledTooLongThresholdMinutes).toBe(25);
  });
});

describe("TV mode (H42)", () => {
  it("defaults to rooms, PATCH requires TV_CONTROL, changes persist in Valkey and broadcast on tv", async () => {
    const initial = await app.inject({ method: "GET", url: "/api/tv/mode" }); // Public.
    expect(initial.statusCode).toBe(200);
    expect(initial.json()).toMatchObject({ mode: "rooms", payload: null });

    const forbidden = await app.inject({
      method: "PATCH",
      url: "/api/tv/mode",
      headers: asUser(operatorId),
      payload: { mode: "wifi" },
    });
    expect(forbidden.statusCode).toBe(403);

    const tvController = await createUserWithCapabilities([CAPABILITIES.TV_CONTROL]);
    const before = await broadcastCount("tv");
    const res = await app.inject({
      method: "PATCH",
      url: "/api/tv/mode",
      headers: asUser(tvController),
      payload: { mode: "live", payload: null },
    });
    expect(res.statusCode).toBe(200);
    expect(await broadcastCount("tv")).toBe(before + 1);

    const read = await app.inject({ method: "GET", url: "/api/tv/mode" });
    expect(read.json()).toMatchObject({
      mode: "live",
      payload: null,
    });

    const { valkey } = await import("../../src/lib/valkey.js");
    expect(await valkey.get("tv:mode")).not.toBeNull();
  });
});

describe("TV display language (H42)", () => {
  it("defaults to null, PATCH requires TV_CONTROL, persists it and broadcasts on tv", async () => {
    const initial = await app.inject({ method: "GET", url: "/api/tv/config" }); // Public.
    expect(initial.statusCode).toBe(200);
    expect(initial.json()).toMatchObject({ language: null });

    const forbidden = await app.inject({
      method: "PATCH",
      url: "/api/tv/config",
      headers: asUser(operatorId),
      payload: { language: "gl" },
    });
    expect(forbidden.statusCode).toBe(403);

    const tvController = await createUserWithCapabilities([CAPABILITIES.TV_CONTROL]);
    const before = await broadcastCount("tv");
    const res = await app.inject({
      method: "PATCH",
      url: "/api/tv/config",
      headers: asUser(tvController),
      payload: { language: "gl" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ language: "gl" });
    expect(await broadcastCount("tv")).toBe(before + 1);

    const read = await app.inject({ method: "GET", url: "/api/tv/config" });
    expect(read.json()).toMatchObject({ language: "gl" });

    const cleared = await app.inject({
      method: "PATCH",
      url: "/api/tv/config",
      headers: asUser(tvController),
      payload: { language: null },
    });
    expect(cleared.json()).toMatchObject({ language: null });
  });
});

describe("SSE streams (H41/H42)", () => {
  it("keeps the operational queue stream authorized while the TV stream remains public", async () => {
    const anonymousQueue = await app.inject({ method: "GET", url: "/api/queue/stream" });
    expect(anonymousQueue.statusCode).toBe(401);

    // payloadAsStream keeps the never-ending SSE body from hanging the test.
    for (const { url, headers } of [
      { url: "/api/queue/stream", headers: asUser(operatorId) },
      { url: "/api/tv/stream", headers: undefined },
    ]) {
      const res = await app.inject({
        method: "GET",
        url,
        headers: { origin: "https://hackos.example.test", ...headers },
        payloadAsStream: true,
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toBe("text/event-stream");
      expect(res.headers["access-control-allow-origin"]).toBe("https://hackos.example.test");
      expect(res.headers["access-control-allow-credentials"]).toBe("true");
      const firstChunk: Buffer = await new Promise((resolve, reject) => {
        res.stream().once("data", resolve);
        res.stream().once("error", reject);
      });
      expect(firstChunk.toString()).toContain(": connected");
      res.stream().destroy();
    }
  });

  it("gates the authenticated tv refresh stream behind TV_CONTROL (H42)", async () => {
    const anonymous = await app.inject({ method: "GET", url: "/api/events/stream?topic=tv" });
    expect(anonymous.statusCode).toBe(401);

    const forbidden = await app.inject({
      method: "GET",
      url: "/api/events/stream?topic=tv",
      headers: asUser(operatorId),
    });
    expect(forbidden.statusCode).toBe(403);

    const tvController = await createUserWithCapabilities([CAPABILITIES.TV_CONTROL]);
    const res = await app.inject({
      method: "GET",
      url: "/api/events/stream?topic=tv",
      headers: asUser(tvController),
      payloadAsStream: true,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("text/event-stream");
    res.stream().destroy();
  });
});
