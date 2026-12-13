import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, buildTestApp, createUserWithCapabilities, truncateAll } from "../helpers.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  mergeChallengesIntoOneGroup,
  queueGroupOf,
} from "./fixtures.js";

/** Rooms & assignment admin, settings, enqueue (H29 admin surface, QUEUE_ADMIN). */

let app: App;
let adminId: number;
let operatorId: number;

beforeEach(async () => {
  await truncateAll();
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
  // restore queue_settings defaults (truncateAll keeps the singleton row)
  const { pool } = await import("../../src/db/pool.js");
  await pool.query(
    `UPDATE queue_settings SET handoff_buffer_minutes = 5, schedule_start_at = NULL,
       schedule_end_at = NULL, pre_call_notification_eta_minutes = 10, requeue_prompt_default = 'ask'
     WHERE id = 1`,
  );
  adminId = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
  operatorId = await createUserWithCapabilities([CAPABILITIES.QUEUE_OPERATE]);
  app ??= await buildTestApp();
});

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  const { pool } = await import("../../src/db/pool.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

describe("rooms CRUD + assignments (QUEUE_ADMIN)", () => {
  it("deletes an unused assigned room, audits once, and replays the deletion", async () => {
    const roomId = await createRoom();
    const challengeId = await createChallenge();
    await assignChallengeToRoom(roomId, challengeId);
    const request = {
      method: "DELETE" as const,
      url: `/api/queue/rooms/${roomId}`,
      headers: { ...asUser(adminId), "idempotency-key": crypto.randomUUID() },
    };
    expect((await app.inject({ ...request, headers: asUser(operatorId) })).statusCode).toBe(403);
    const deleted = await app.inject(request);
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ ok: true });
    const replay = await app.inject(request);
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(deleted.json());
    const { pool } = await import("../../src/db/pool.js");
    for (const table of ["rooms", "room_enterprises", "room_queue_groups", "room_queue_state"]) {
      const column = table === "rooms" ? "id" : "room_id";
      expect(
        (await pool.query(`SELECT * FROM ${table} WHERE ${column} = $1`, [roomId])).rows,
      ).toHaveLength(0);
    }
    expect(
      (await pool.query(`SELECT * FROM challenges WHERE id = $1`, [challengeId])).rows,
    ).toHaveLength(1);
    const auditRows = (
      await pool.query(
        `SELECT * FROM audit_log WHERE entity_type = 'room' AND entity_id = $1 AND action = 'delete'`,
        [String(roomId)],
      )
    ).rows;
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0].before.room.id).toBe(roomId);
    expect((await app.inject({ ...request, headers: asUser(adminId) })).statusCode).toBe(404);
  });

  it.each(["called", "completed"])("preserves rooms referenced by %s teams", async (status) => {
    const roomId = await createRoom();
    const challengeId = await createChallenge();
    const { repoId } = await createRepoWithTeam();
    await assignChallengeToRoom(roomId, challengeId);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, assigned_room_id, status, position) VALUES ($1, $2, $3, $4, 1)`,
      [challengeId, repoId, roomId, status],
    );
    const res = await app.inject({
      method: "DELETE",
      url: `/api/queue/rooms/${roomId}`,
      headers: asUser(adminId),
    });
    expect(res.statusCode).toBe(409);
    expect(
      (await pool.query(`SELECT * FROM room_queue_groups WHERE room_id = $1`, [roomId])).rows,
    ).toHaveLength(1);
    expect(
      (
        await pool.query(
          `SELECT * FROM audit_log WHERE entity_type = 'room' AND entity_id = $1 AND action = 'delete'`,
          [String(roomId)],
        )
      ).rows,
    ).toHaveLength(0);
  });

  it("preserves a room referenced only by a historical judging session", async () => {
    const roomId = await createRoom();
    const challengeId = await createChallenge();
    const { repoId } = await createRepoWithTeam();
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, position) VALUES ($1, $2, 'completed', 1) RETURNING id`,
      [challengeId, repoId],
    );
    await pool.query(
      `INSERT INTO judging_session (queue_entry_id, room_id, ended_at) VALUES ($1, $2, now())`,
      [rows[0].id, roomId],
    );
    const res = await app.inject({
      method: "DELETE",
      url: `/api/queue/rooms/${roomId}`,
      headers: asUser(adminId),
    });
    expect(res.statusCode).toBe(409);
    expect((await pool.query(`SELECT * FROM rooms WHERE id = $1`, [roomId])).rows).toHaveLength(1);
  });

  it("allows exactly one concurrent room deletion", async () => {
    const roomId = await createRoom();
    const results = await Promise.all(
      [1, 2].map(() =>
        app.inject({
          method: "DELETE",
          url: `/api/queue/rooms/${roomId}`,
          headers: asUser(adminId),
        }),
      ),
    );
    expect(results.map((res) => res.statusCode).sort()).toEqual([200, 404]);
  });

  it("lets a global queue admin open the empty room list", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/queue/rooms",
      headers: asUser(adminId),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  it("creates an operationally paused room; operators can read but not create", async () => {
    const forbidden = await app.inject({
      method: "POST",
      url: "/api/queue/rooms",
      headers: asUser(operatorId),
      payload: { name: "Sala 1" },
    });
    expect(forbidden.statusCode).toBe(403);

    const res = await app.inject({
      method: "POST",
      url: "/api/queue/rooms",
      headers: asUser(adminId),
      payload: { name: "Sala 1", location: "planta 2" },
    });
    expect(res.statusCode).toBe(201);
    const roomId = res.json().id;

    const read = await app.inject({
      method: "GET",
      url: `/api/queue/rooms/${roomId}`,
      headers: asUser(operatorId),
    });
    expect(read.statusCode).toBe(200);
    expect(read.json().status).toBe("paused");
    expect(read.json().queueState.max_in_waiting_area).toBe(2);
    expect(read.json().queueState.is_paused).toBe(true);
  });

  it("does not auto-fill a newly created room until it is resumed", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/queue/rooms",
      headers: asUser(adminId),
      payload: { name: "Paused room" },
    });
    const roomId = created.json().id;
    const challengeId = await createChallenge();
    const { repoId } = await createRepoWithTeam();
    await assignChallengeToRoom(roomId, challengeId);
    const { pool } = await import("../../src/db/pool.js");
    const { rows: entries } = await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, position)
       VALUES ($1, $2, 'waiting', 1) RETURNING id`,
      [challengeId, repoId],
    );

    const { pumpTick } = await import("../../src/modules/queue/pump.js");
    await pumpTick();
    expect(
      (await pool.query(`SELECT status FROM queue_entries WHERE id = $1`, [entries[0].id])).rows[0]
        .status,
    ).toBe("waiting");

    const resumed = await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomId}/resume`,
      // H35 allows the queue operator (or a judge), not the room administrator
      // who only owns setup/settings (QUEUE_ADMIN).
      headers: asUser(operatorId),
    });
    expect(resumed.statusCode).toBe(200);
    expect(
      (await pool.query(`SELECT status FROM queue_entries WHERE id = $1`, [entries[0].id])).rows[0]
        .status,
    ).toBe("called");
  });

  it("updates room fields and the room waiting quota; pace is not a room setting (#997)", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/queue/rooms",
      headers: asUser(adminId),
      payload: { name: "Sala 2" },
    });
    const roomId = created.json().id;

    const patched = await app.inject({
      method: "PATCH",
      url: `/api/queue/rooms/${roomId}`,
      headers: asUser(adminId),
      payload: { name: "Sala 2 bis", status: "active" },
    });
    expect(patched.json().name).toBe("Sala 2 bis");
    expect(patched.json().status).toBe("active");

    const state = await app.inject({
      method: "PATCH",
      url: `/api/queue/rooms/${roomId}/state`,
      headers: asUser(adminId),
      payload: { maxInWaitingArea: 3, desiredMinutesPerTeam: 15 },
    });
    expect(state.statusCode).toBe(200);
    expect(state.json().max_in_waiting_area).toBe(3);
    expect(state.json()).not.toHaveProperty("desired_minutes_per_team");
    const { pool } = await import("../../src/db/pool.js");
    expect(
      (await pool.query(`SELECT count(*)::int n FROM audit_log WHERE action='judging_timing'`))
        .rows[0].n,
    ).toBe(0);
  });

  it("assigning a room to an enterprise auto-serves its one queue, unassigning clears both", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/queue/rooms",
      headers: asUser(adminId),
      payload: { name: "Sala 3" },
    });
    const roomId = created.json().id;
    const challengeId = await createChallenge();
    const queueGroupId = await queueGroupOf(challengeId);
    const { pool } = await import("../../src/db/pool.js");
    const enterpriseId = (
      await pool.query(`SELECT enterprise_id FROM queue_groups WHERE id = $1`, [queueGroupId])
    ).rows[0].enterprise_id;

    const assign = await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomId}/enterprise`,
      headers: asUser(adminId),
      payload: { enterpriseId },
    });
    expect(assign.statusCode).toBe(201);
    expect(assign.json()).toMatchObject({ roomId, enterpriseId, queueGroupId });

    expect(
      (await pool.query(`SELECT * FROM room_enterprises WHERE room_id = $1`, [roomId])).rows,
    ).toHaveLength(1);
    expect(
      (await pool.query(`SELECT * FROM room_queue_groups WHERE room_id = $1`, [roomId])).rows,
    ).toHaveLength(1);

    await app.inject({
      method: "DELETE",
      url: `/api/queue/rooms/${roomId}/enterprise`,
      headers: asUser(adminId),
    });
    expect(
      (await pool.query(`SELECT * FROM room_enterprises WHERE room_id = $1`, [roomId])).rows,
    ).toHaveLength(0);
    expect(
      (await pool.query(`SELECT * FROM room_queue_groups WHERE room_id = $1`, [roomId])).rows,
    ).toHaveLength(0);
  });

  it("replaces a room's enterprise instead of accumulating many, resolving the new one's queue", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/queue/rooms",
      headers: asUser(adminId),
      payload: { name: "Sala única" },
    });
    const roomId = created.json().id;
    const firstChallengeId = await createChallenge();
    const secondChallengeId = await createChallenge();
    const { pool } = await import("../../src/db/pool.js");
    const enterpriseOf = async (challengeId: number) => {
      const groupId = await queueGroupOf(challengeId);
      return (await pool.query(`SELECT enterprise_id FROM queue_groups WHERE id = $1`, [groupId]))
        .rows[0].enterprise_id;
    };

    await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomId}/enterprise`,
      headers: asUser(adminId),
      payload: { enterpriseId: await enterpriseOf(firstChallengeId) },
    });

    const secondEnterpriseId = await enterpriseOf(secondChallengeId);
    const secondGroupId = await queueGroupOf(secondChallengeId);
    const replace = await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomId}/enterprise`,
      headers: asUser(adminId),
      payload: { enterpriseId: secondEnterpriseId },
    });
    expect(replace.statusCode).toBe(201);

    expect(
      (await pool.query(`SELECT enterprise_id FROM room_enterprises WHERE room_id = $1`, [roomId]))
        .rows,
    ).toEqual([{ enterprise_id: secondEnterpriseId }]);
    expect(
      (
        await pool.query(`SELECT queue_group_id FROM room_queue_groups WHERE room_id = $1`, [
          roomId,
        ])
      ).rows,
    ).toEqual([{ queue_group_id: secondGroupId }]);
  });

  it("does not auto-serve a queue when the enterprise runs zero or several", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/queue/rooms",
      headers: asUser(adminId),
      payload: { name: "Sala ambigua" },
    });
    const roomId = created.json().id;
    const { enterpriseId: multiEnterpriseId } = await createEnterpriseChallenges(2);

    const assign = await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomId}/enterprise`,
      headers: asUser(adminId),
      payload: { enterpriseId: multiEnterpriseId },
    });
    expect(assign.statusCode).toBe(201);
    expect(assign.json().queueGroupId).toBeNull();

    const { pool } = await import("../../src/db/pool.js");
    expect(
      (await pool.query(`SELECT * FROM room_queue_groups WHERE room_id = $1`, [roomId])).rows,
    ).toHaveLength(0);
    // The room is still pooled into the enterprise — Judging queues resolves
    // which of its several queues the room actually serves, if any.
    expect(
      (await pool.query(`SELECT enterprise_id FROM room_enterprises WHERE room_id = $1`, [roomId]))
        .rows,
    ).toEqual([{ enterprise_id: multiEnterpriseId }]);
  });

  it("keeps room graphs inside one fixture boundary for writes and global lists", async () => {
    const fixtureAdminId = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const { pool } = await import("../../src/db/pool.js");
    const {
      enterpriseId: fixtureEnterpriseId,
      repId: fixtureRepId,
      challengeIds,
    } = await createEnterpriseChallenges(1);
    const fixtureChallengeId = challengeIds[0]!;
    await pool.query(`UPDATE users SET is_test_account = true WHERE id IN ($1, $2)`, [
      fixtureAdminId,
      fixtureRepId,
    ]);
    await pool.query(`UPDATE challenges SET is_test_account = true WHERE id = $1`, [
      fixtureChallengeId,
    ]);

    const fixtureRoomId = await createRoom();
    await assignChallengeToRoom(fixtureRoomId, fixtureChallengeId);

    const { enterpriseId: realEnterpriseId } = await createEnterpriseChallenges(1);
    const fixtureQueueList = await app.inject({
      method: "GET",
      url: "/api/queue/groups",
      headers: asUser(fixtureAdminId),
    });
    expect(fixtureQueueList.statusCode).toBe(200);
    expect(fixtureQueueList.json()).toEqual({ groups: [] });

    const realRoomId = await createRoom();
    const realAssignment = await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${realRoomId}/enterprise`,
      headers: { ...asUser(adminId), "idempotency-key": crypto.randomUUID() },
      payload: { enterpriseId: realEnterpriseId },
    });
    expect(realAssignment.statusCode).toBe(201);

    const bareRoomId = await createRoom();
    const realToFixture = await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${bareRoomId}/enterprise`,
      headers: { ...asUser(adminId), "idempotency-key": crypto.randomUUID() },
      payload: { enterpriseId: fixtureEnterpriseId },
    });
    expect(realToFixture.statusCode).toBe(404);
    expect(
      (await pool.query(`SELECT 1 FROM room_enterprises WHERE room_id = $1`, [bareRoomId]))
        .rowCount,
    ).toBe(0);

    const realPatchFixture = await app.inject({
      method: "PATCH",
      url: `/api/queue/rooms/${fixtureRoomId}`,
      headers: asUser(adminId),
      payload: { name: "Leaked synthetic room" },
    });
    expect(realPatchFixture.statusCode).toBe(404);

    const realStateFixture = await app.inject({
      method: "PATCH",
      url: `/api/queue/rooms/${fixtureRoomId}/state`,
      headers: asUser(adminId),
      payload: { maxInWaitingArea: 9 },
    });
    expect(realStateFixture.statusCode).toBe(404);

    const realReplaceFixture = await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${fixtureRoomId}/enterprise`,
      headers: { ...asUser(adminId), "idempotency-key": crypto.randomUUID() },
      payload: { enterpriseId: realEnterpriseId },
    });
    expect(realReplaceFixture.statusCode).toBe(404);
    expect(
      (
        await pool.query(`SELECT enterprise_id FROM room_enterprises WHERE room_id = $1`, [
          fixtureRoomId,
        ])
      ).rows,
    ).toEqual([{ enterprise_id: fixtureEnterpriseId }]);

    const realDeleteFixture = await app.inject({
      method: "DELETE",
      url: `/api/queue/rooms/${fixtureRoomId}/enterprise`,
      headers: asUser(adminId),
    });
    expect(realDeleteFixture.statusCode).toBe(404);
    expect(
      (await pool.query(`SELECT 1 FROM room_queue_groups WHERE room_id = $1`, [fixtureRoomId]))
        .rowCount,
    ).toBe(1);

    const fixturePatchReal = await app.inject({
      method: "PATCH",
      url: `/api/queue/rooms/${realRoomId}`,
      headers: asUser(fixtureAdminId),
      payload: { name: "Leaked real room" },
    });
    expect(fixturePatchReal.statusCode).toBe(403);

    const fixtureReplaceReal = await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${realRoomId}/enterprise`,
      headers: { ...asUser(fixtureAdminId), "idempotency-key": crypto.randomUUID() },
      payload: { enterpriseId: realEnterpriseId },
    });
    expect(fixtureReplaceReal.statusCode).toBe(403);

    const fixtureList = await app.inject({
      method: "GET",
      url: "/api/queue/rooms",
      headers: asUser(fixtureAdminId),
    });
    expect(fixtureList.statusCode).toBe(200);
    expect(fixtureList.json().map((room: { id: number }) => room.id)).toContain(fixtureRoomId);
    expect(fixtureList.json().map((room: { id: number }) => room.id)).not.toContain(realRoomId);

    const realList = await app.inject({
      method: "GET",
      url: "/api/queue/rooms",
      headers: asUser(adminId),
    });
    expect(realList.statusCode).toBe(200);
    expect(realList.json().map((room: { id: number }) => room.id)).toContain(realRoomId);
    expect(realList.json().map((room: { id: number }) => room.id)).not.toContain(fixtureRoomId);

    const fixtureDeleteReal = await app.inject({
      method: "DELETE",
      url: `/api/queue/rooms/${realRoomId}/enterprise`,
      headers: asUser(fixtureAdminId),
    });
    expect(fixtureDeleteReal.statusCode).toBe(403);
  });
});

describe("queue_settings singleton", () => {
  it("PATCHes the singleton; operators read-only", async () => {
    const res = await app.inject({
      method: "PATCH",
      url: "/api/queue/settings",
      headers: asUser(adminId),
      payload: { preCallNotificationEtaMinutes: 7, scheduleEndAt: "2026-07-04T18:00:00Z" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().pre_call_notification_eta_minutes).toBe(7);

    // H53: audited with before/after, and the timings are range-checked.
    const { pool } = await import("../../src/db/pool.js");
    const { rows: audits } = await pool.query(
      `SELECT actor_id, before, after FROM audit_log WHERE entity_type = 'queue_settings'`,
    );
    expect(audits).toHaveLength(1);
    expect(audits[0].actor_id).toBe(adminId);
    expect(audits[0].after.pre_call_notification_eta_minutes).toBe(7);
    for (const payload of [
      { preCallNotificationEtaMinutes: 241 },
      { preCallNotificationEtaMinutes: -1 },
      { calledTooLongThresholdMinutes: 0 },
      { calledTooLongThresholdMinutes: 241 },
    ]) {
      const bad = await app.inject({
        method: "PATCH",
        url: "/api/queue/settings",
        headers: asUser(adminId),
        payload,
      });
      expect(bad.statusCode, JSON.stringify(payload)).toBe(400);
    }

    const read = await app.inject({
      method: "GET",
      url: "/api/queue/settings",
      headers: asUser(operatorId),
    });
    expect(read.statusCode).toBe(200);
    expect(read.json().pre_call_notification_eta_minutes).toBe(7);

    const forbidden = await app.inject({
      method: "PATCH",
      url: "/api/queue/settings",
      headers: asUser(operatorId),
      payload: { preCallNotificationEtaMinutes: 3 },
    });
    expect(forbidden.statusCode).toBe(403);
  });
});

describe("enqueue a challenge (H29 admin)", () => {
  it("enqueues an explicit repo list, one entry per (challenge, repo); duplicates reported", async () => {
    const challengeId = await createChallenge();
    const { repoId: r1 } = await createRepoWithTeam();
    const { repoId: r2 } = await createRepoWithTeam();

    const res = await app.inject({
      method: "POST",
      url: `/api/queue/challenges/${challengeId}/enqueue`,
      headers: asUser(adminId),
      payload: { repoIds: [r1, r2] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().inserted).toHaveLength(2);

    const again = await app.inject({
      method: "POST",
      url: `/api/queue/challenges/${challengeId}/enqueue`,
      headers: asUser(adminId),
      payload: { repoIds: [r1] },
    });
    expect(again.json().inserted).toHaveLength(0);
    expect(again.json().alreadyQueued).toEqual([r1]);

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM queue_entries WHERE challenge_id = $1`,
      [challengeId],
    );
    expect(rows[0].n).toBe(2); // invariant 1: max one entry per (challenge, repo)
  });

  it("enqueues submitted native challenge intent when no repo list is given (H21)", async () => {
    const challengeId = await createChallenge();
    const { repoId: tagged } = await createRepoWithTeam();
    const { repoId: untagged } = await createRepoWithTeam();
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`INSERT INTO project_challenges (repo_id, challenge_id) VALUES ($1, $2)`, [
      tagged,
      challengeId,
    ]);

    const res = await app.inject({
      method: "POST",
      url: `/api/queue/challenges/${challengeId}/enqueue`,
      headers: asUser(adminId),
      payload: {},
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().inserted).toHaveLength(1);

    const { rows } = await pool.query(`SELECT repo_id FROM queue_entries WHERE challenge_id = $1`, [
      challengeId,
    ]);
    expect(rows.map((r: { repo_id: number }) => r.repo_id)).toEqual([tagged]);
    expect(rows.map((r: { repo_id: number }) => r.repo_id)).not.toContain(untagged);
  });

  it("enqueue history rows exist per inserted entry", async () => {
    const challengeId = await createChallenge();
    const { repoId } = await createRepoWithTeam();
    await app.inject({
      method: "POST",
      url: `/api/queue/challenges/${challengeId}/enqueue`,
      headers: asUser(adminId),
      payload: { repoIds: [repoId] },
    });
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT h.* FROM queue_history h JOIN queue_entries qe ON qe.id = h.queue_entry_id
        WHERE qe.challenge_id = $1 AND h.action = 'enqueue'`,
      [challengeId],
    );
    expect(rows).toHaveLength(1);
  });

  it("generates queues for all native challenge selections", async () => {
    const ch1 = await createChallenge();
    const ch2 = await createChallenge();
    const { repoId: r1 } = await createRepoWithTeam();
    const { repoId: r2 } = await createRepoWithTeam();
    await createRepoWithTeam(); // An unselected project must not enter either queue.
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `INSERT INTO project_challenges (repo_id, challenge_id) VALUES ($1, $2), ($3, $4)`,
      [r1, ch1, r2, ch2],
    );

    const res = await app.inject({
      method: "POST",
      url: "/api/queue/challenges/enqueue-all",
      headers: asUser(adminId),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().inserted).toBe(2);

    const rows = await pool.query(
      `SELECT challenge_id, repo_id FROM queue_entries ORDER BY challenge_id, repo_id`,
    );
    expect(rows.rows).toEqual([
      { challenge_id: ch1, repo_id: r1 },
      { challenge_id: ch2, repo_id: r2 },
    ]);
  });

  it("uses project early, middle and late preferences on first generation", async () => {
    const challengeId = await createChallenge();
    const { repoId: late } = await createRepoWithTeam();
    const { repoId: middle } = await createRepoWithTeam();
    const { repoId: early } = await createRepoWithTeam();
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `INSERT INTO project_challenges (repo_id, challenge_id) VALUES ($1, $4), ($2, $4), ($3, $4)`,
      [late, middle, early, challengeId],
    );
    await pool.query(
      `UPDATE repos SET presentation_timing_preference = CASE id WHEN $1 THEN 'late' WHEN $2 THEN 'middle' ELSE 'early' END WHERE id=ANY($3::int[])`,
      [late, middle, [late, middle, early]],
    );

    const generated = await app.inject({
      method: "POST",
      url: `/api/queue/groups/${await queueGroupOf(challengeId)}/generate`,
      headers: asUser(adminId),
    });
    expect(generated.statusCode).toBe(200);
    const entries = await pool.query(
      `SELECT repo_id, position FROM queue_entries WHERE challenge_id = $1 ORDER BY position`,
      [challengeId],
    );
    expect(entries.rows).toEqual([
      { repo_id: early, position: 1 },
      { repo_id: middle, position: 2 },
      { repo_id: late, position: 3 },
    ]);
  });

  it("keeps an existing queue's manual order when a new team prefers early", async () => {
    const challengeId = await createChallenge();
    const { repoId: existing } = await createRepoWithTeam();
    const { repoId: early } = await createRepoWithTeam();
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `INSERT INTO project_challenges (repo_id, challenge_id) VALUES ($1, $3), ($2, $3)`,
      [existing, early, challengeId],
    );
    await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, position) VALUES ($1, $2, 'waiting', 1)`,
      [challengeId, existing],
    );
    await pool.query(`UPDATE repos SET presentation_timing_preference='early' WHERE id=$1`, [
      early,
    ]);

    const generated = await app.inject({
      method: "POST",
      url: `/api/queue/groups/${await queueGroupOf(challengeId)}/generate`,
      headers: asUser(adminId),
    });
    expect(generated.statusCode).toBe(200);
    const entries = await pool.query(
      `SELECT repo_id, position FROM queue_entries WHERE challenge_id = $1 ORDER BY position`,
      [challengeId],
    );
    expect(entries.rows).toEqual([
      { repo_id: existing, position: 1 },
      { repo_id: early, position: 2 },
    ]);
  });

  it("uses each project preference once in a shared queue while keeping one visible repo entry", async () => {
    const { challengeIds } = await createEnterpriseChallenges(2);
    const [firstChallengeId, secondChallengeId] = challengeIds;
    const queueGroupId = await mergeChallengesIntoOneGroup(challengeIds);
    const { repoId: late } = await createRepoWithTeam();
    const { repoId: early } = await createRepoWithTeam();
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `INSERT INTO project_challenges(repo_id,challenge_id) SELECT r,c FROM unnest($1::int[]) r CROSS JOIN unnest($2::int[]) c`,
      [[late, early], challengeIds],
    );
    await pool.query(
      `UPDATE repos SET presentation_timing_preference=CASE id WHEN $1 THEN 'late' ELSE 'early' END WHERE id=ANY($2::int[])`,
      [late, [late, early]],
    );

    const generated = await app.inject({
      method: "POST",
      url: `/api/queue/groups/${queueGroupId}/generate`,
      headers: asUser(adminId),
    });
    expect(generated.statusCode).toBe(200);
    expect(generated.json()).toMatchObject({ inserted: 4 });
    const visible = await app.inject({
      method: "GET",
      url: `/api/queue/groups/${queueGroupId}/queue`,
      headers: asUser(adminId),
    });
    expect(visible.statusCode).toBe(200);
    expect(visible.json().entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          repo_id: early,
          queued_challenge_ids: [firstChallengeId, secondChallengeId],
        }),
        expect.objectContaining({
          repo_id: late,
          queued_challenge_ids: [firstChallengeId, secondChallengeId],
        }),
      ]),
    );
    expect(visible.json().entries.map((entry: { repo_id: number }) => entry.repo_id)).toEqual([
      early,
      late,
    ]);
  });

  it("regenerates one queue incrementally and clears it only before evaluation", async () => {
    const challengeId = await createChallenge();
    const { repoId: first } = await createRepoWithTeam();
    const { repoId: second } = await createRepoWithTeam();
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `INSERT INTO project_challenges (repo_id, challenge_id) VALUES ($1, $2), ($3, $2)`,
      [first, challengeId, second],
    );
    const groupId = await queueGroupOf(challengeId);

    const generated = await app.inject({
      method: "POST",
      url: `/api/queue/groups/${groupId}/generate`,
      headers: asUser(adminId),
    });
    expect(generated.statusCode).toBe(200);
    expect(generated.json()).toMatchObject({ inserted: 2, revived: 0 });
    const before = await pool.query(
      `SELECT repo_id, position FROM queue_entries WHERE challenge_id = $1 ORDER BY repo_id`,
      [challengeId],
    );

    const { repoId: addedLater } = await createRepoWithTeam();
    await pool.query(`INSERT INTO project_challenges (repo_id, challenge_id) VALUES ($1, $2)`, [
      addedLater,
      challengeId,
    ]);
    const regenerated = await app.inject({
      method: "POST",
      url: `/api/queue/groups/${groupId}/generate`,
      headers: asUser(adminId),
    });
    expect(regenerated.json()).toMatchObject({ inserted: 1, revived: 0 });
    const after = await pool.query(
      `SELECT repo_id, position FROM queue_entries WHERE challenge_id = $1 ORDER BY repo_id`,
      [challengeId],
    );
    expect(after.rows.slice(0, 2)).toEqual(before.rows);
    expect(after.rows[2]).toMatchObject({ repo_id: addedLater, position: 3 });

    const cleared = await app.inject({
      method: "DELETE",
      url: `/api/queue/groups/${groupId}/entries`,
      headers: asUser(adminId),
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toEqual({ cleared: 3 });
    const clearedHistory = await pool.query(
      `SELECT queue_entry_id, previous_status, new_status FROM queue_history
        WHERE action = 'queue_clear' ORDER BY queue_entry_id`,
    );
    expect(clearedHistory.rows).toHaveLength(3);
    expect(
      clearedHistory.rows.every(
        (row) => row.previous_status === "waiting" && row.new_status === "cancelled",
      ),
    ).toBe(true);
    const clearedAudits = await pool.query(
      `SELECT entity_id FROM audit_log WHERE entity_type = 'queue_entry' AND action = 'queue_clear' ORDER BY entity_id::int`,
    );
    expect(clearedAudits.rows.map((row) => Number(row.entity_id))).toEqual(
      clearedHistory.rows.map((row) => row.queue_entry_id),
    );
    expect(
      (await pool.query(`SELECT count(*)::int AS n FROM queue_entries WHERE status = 'waiting'`))
        .rows[0].n,
    ).toBe(0);

    const restored = await app.inject({
      method: "POST",
      url: `/api/queue/groups/${groupId}/generate`,
      headers: asUser(adminId),
    });
    expect(restored.json()).toMatchObject({ inserted: 0, revived: 3 });

    await pool.query(
      `UPDATE queue_entries SET status = 'completed' WHERE challenge_id = $1 AND repo_id = $2`,
      [challengeId, first],
    );
    const refused = await app.inject({
      method: "DELETE",
      url: `/api/queue/groups/${groupId}/entries`,
      headers: asUser(adminId),
    });
    expect(refused.statusCode).toBe(409);
  });
});
