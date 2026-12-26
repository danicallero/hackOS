import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignQueueGroupToRoom,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  mergeChallengesIntoOneGroup,
  queueGroupOf,
} from "./fixtures.js";

/** H29, H46: one waiting capacity per queue, which each of its rooms may change for itself. */

const getApp = useTestApp();
let adminId: number;

beforeEach(async () => {
  adminId = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
});

async function request(
  method: "GET" | "PATCH" | "POST",
  url: string,
  payload?: Record<string, unknown>,
  userId = adminId,
) {
  const app = await getApp();
  return app.inject({
    method,
    url,
    headers: { ...asUser(userId), "idempotency-key": crypto.randomUUID() },
    ...(payload ? { payload } : {}),
  });
}

const editQueue = (queueId: number, maxInWaitingArea: unknown, userId?: number) =>
  request("PATCH", `/api/queue/groups/${queueId}`, { maxInWaitingArea }, userId);
const editRoom = (roomId: number, maxInWaitingArea: unknown, userId?: number) =>
  request("PATCH", `/api/queue/rooms/${roomId}/state`, { maxInWaitingArea }, userId);
const editChallenge = (challengeId: number, maxInWaitingArea: unknown, userId?: number) =>
  request("PATCH", `/api/challenges/${challengeId}`, { maxInWaitingArea }, userId);

async function capacities(queueId: number) {
  const { rows } = await pool.query(
    `SELECT qg.max_in_waiting_area AS queue,
            array(SELECT rqg.max_in_waiting_area FROM room_queue_groups rqg
                   WHERE rqg.queue_group_id = qg.id ORDER BY rqg.room_id) AS rooms
       FROM queue_groups qg WHERE qg.id = $1`,
    [queueId],
  );
  return rows[0] as { queue: number; rooms: Array<number | null> };
}

async function seedQueue(rooms: number, challenges = 1) {
  const { enterpriseId, repId, challengeIds } = await createEnterpriseChallenges(challenges);
  const queueId = await mergeChallengesIntoOneGroup(challengeIds);
  const roomIds: number[] = [];
  for (let i = 0; i < rooms; i++) {
    const roomId = await createRoom();
    await assignQueueGroupToRoom(roomId, queueId);
    roomIds.push(roomId);
  }
  return { enterpriseId, repId, challengeIds, challengeId: challengeIds[0]!, queueId, roomIds };
}

async function seedTeams(challengeId: number, teams: number) {
  for (let position = 1; position <= teams; position++) {
    await enqueueRepo(challengeId, (await createRepoWithTeam()).repoId, position);
  }
}

async function calledPerRoom(roomIds: number[]) {
  const { rows } = await pool.query(
    `SELECT assigned_room_id AS id, count(*)::int AS teams FROM queue_entries
      WHERE status = 'called' GROUP BY assigned_room_id`,
  );
  return roomIds.map((roomId) => rows.find((row) => row.id === roomId)?.teams ?? 0);
}

const pump = async () => (await import("../../src/modules/queue/pump.js")).pumpTick();

describe("waiting capacity of a queue and its rooms (H29, H46)", () => {
  it("starts at two and follows the challenge that has the queue to itself", async () => {
    const { challengeId, queueId } = await seedQueue(2);
    expect(await capacities(queueId)).toEqual({ queue: 2, rooms: [null, null] });

    const edited = await editChallenge(challengeId, 4);
    expect(edited.statusCode, edited.body).toBe(200);
    expect(edited.json()).toMatchObject({
      max_in_waiting_area: 4,
      queue: { id: queueId, shared: false },
    });
    expect(await capacities(queueId)).toEqual({ queue: 4, rooms: [null, null] });

    expect((await editChallenge(challengeId, null)).json().max_in_waiting_area).toBe(2);
    expect((await editChallenge(challengeId, 0)).json().max_in_waiting_area).toBe(0);
    expect((await capacities(queueId)).queue).toBe(0);
  });

  it("saves the capacity a challenge is created with", async () => {
    const { enterpriseId } = await createEnterpriseChallenges(1);
    const created = await request("POST", "/api/challenges", {
      enterpriseId,
      title: "Created",
      maxInWaitingArea: 5,
    });
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json().max_in_waiting_area).toBe(5);
    expect((await capacities(await queueGroupOf(Number(created.json().id)))).queue).toBe(5);
  });

  it("refuses the edit from a challenge that shares its queue", async () => {
    const { challengeId, queueId } = await seedQueue(1, 2);
    const refused = await editChallenge(challengeId, 6);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details).toMatchObject({
      code: "queue_capacity_shared",
      queueGroupId: queueId,
    });
    expect((await capacities(queueId)).queue).toBe(2);
    const text = await request("PATCH", `/api/challenges/${challengeId}`, { criteria: "New" });
    expect(text.statusCode, text.body).toBe(200);
    expect(text.json()).toMatchObject({ max_in_waiting_area: 2, queue: { shared: true } });
  });

  it("keeps a room's own value when the queue's changes, until it goes back to it", async () => {
    const { queueId, roomIds } = await seedQueue(2, 2);
    const own = await editRoom(roomIds[0]!, 5);
    expect(own.statusCode, own.body).toBe(200);
    expect(own.json().max_in_waiting_area).toBe(5);

    const queue = await editQueue(queueId, 1);
    expect(queue.statusCode, queue.body).toBe(200);
    expect(queue.json()).toMatchObject({ maxInWaitingArea: 1 });
    expect(
      queue
        .json()
        .rooms.map((room: { id: number; maxInWaitingArea: number | null }) => [
          room.id,
          room.maxInWaitingArea,
        ])
        .sort(),
    ).toEqual([
      [roomIds[0], 5],
      [roomIds[1], null],
    ]);
    const read = await request("GET", `/api/queue/rooms/${roomIds[0]}`);
    expect(read.json().queueState.max_in_waiting_area).toBe(5);

    expect((await editRoom(roomIds[0]!, null)).json().max_in_waiting_area).toBe(1);
    expect(await capacities(queueId)).toEqual({ queue: 1, rooms: [null, null] });
  });

  it("has one value when a single room serves the queue", async () => {
    const { queueId, challengeId, roomIds } = await seedQueue(1);
    await editRoom(roomIds[0]!, 4);
    expect(await capacities(queueId)).toEqual({ queue: 4, rooms: [null] });

    await pool.query(`UPDATE room_queue_groups SET max_in_waiting_area = 9`);
    await editChallenge(challengeId, 3);
    expect(await capacities(queueId)).toEqual({ queue: 3, rooms: [null] });
  });

  it("forgets a room's own value when the room moves to another queue", async () => {
    const { queueId, roomIds, enterpriseId } = await seedQueue(2);
    await editRoom(roomIds[0]!, 5);
    await editRoom(roomIds[1]!, 6);
    const { rows } = await pool.query(
      `INSERT INTO challenges (author, title)
       SELECT id, 'Other' FROM sponsors WHERE enterprise_id = $1 RETURNING id`,
      [enterpriseId],
    );
    const otherQueueId = await queueGroupOf(rows[0].id);
    await pool.query(`UPDATE room_queue_groups SET queue_group_id = $1 WHERE room_id = $2`, [
      otherQueueId,
      roomIds[0],
    ]);
    expect(await capacities(otherQueueId)).toEqual({ queue: 2, rooms: [null] });
    expect(await capacities(queueId)).toEqual({ queue: 2, rooms: [6] });
  });

  it("keeps the highest value when queues merge and the shared one when they split", async () => {
    const { enterpriseId, challengeIds } = await createEnterpriseChallenges(3);
    const queueIds = await Promise.all(challengeIds.map(queueGroupOf));
    const kept = [await createRoom(), await createRoom()];
    for (const roomId of kept) await assignQueueGroupToRoom(roomId, queueIds[0]!);
    const moved = await createRoom();
    await assignQueueGroupToRoom(moved, queueIds[1]!);
    await editRoom(kept[0]!, 1);
    await pool.query(`UPDATE room_queue_groups SET max_in_waiting_area = 8 WHERE room_id = $1`, [
      moved,
    ]);
    await editQueue(queueIds[2]!, 7);

    const merged = await request("POST", `/api/enterprises/${enterpriseId}/queue-groups/merge`, {
      challengeIds,
      displayName: "Shared",
    });
    expect(merged.statusCode, merged.body).toBe(201);
    const queueId = Number(merged.json().id);
    expect(await capacities(queueId)).toEqual({ queue: 7, rooms: [1, null, null] });

    await editQueue(queueId, 4);
    const split = await request(
      "POST",
      `/api/enterprises/${enterpriseId}/queue-groups/${queueId}/split`,
      {},
    );
    expect(split.statusCode, split.body).toBe(200);
    expect(
      split.json().groups.map((group: { maxInWaitingArea: number }) => group.maxInWaitingArea),
    ).toEqual([4, 4, 4]);
    expect((await capacities(queueId)).rooms).toContain(1);
  });

  it("fills each room up to its own value, and further once the queue's rises", async () => {
    const { challengeId, queueId, roomIds } = await seedQueue(3);
    await editQueue(queueId, 1);
    await editRoom(roomIds[1]!, 3);
    await editRoom(roomIds[2]!, 0);
    await seedTeams(challengeId, 12);

    await pump();
    expect(await calledPerRoom(roomIds)).toEqual([1, 3, 0]);

    await editChallenge(challengeId, 2);
    await pump();
    expect(await calledPerRoom(roomIds)).toEqual([2, 3, 0]);
  });

  it("applies the same limit to a call made by hand", async () => {
    const { challengeId, queueId, roomIds } = await seedQueue(2);
    await editQueue(queueId, 1);
    await editRoom(roomIds[1]!, 2);
    await seedTeams(challengeId, 5);
    const call = async (roomId: number) =>
      (await request("POST", `/api/queue/rooms/${roomId}/call-next`, {})).statusCode;

    expect([await call(roomIds[0]!), await call(roomIds[0]!)]).toEqual([200, 409]);
    expect([await call(roomIds[1]!), await call(roomIds[1]!), await call(roomIds[1]!)]).toEqual([
      200, 200, 409,
    ]);
  });

  it("lets a company change its queue but not a single room", async () => {
    const { repId, queueId, roomIds, challengeId } = await seedQueue(2);
    expect((await editQueue(queueId, 3, repId)).statusCode).toBe(200);
    expect((await editChallenge(challengeId, 4, repId)).statusCode).toBe(200);
    expect((await editRoom(roomIds[0]!, 5, repId)).statusCode).toBe(403);
    const outsider = await createUser();
    expect((await editQueue(queueId, 9, outsider)).statusCode).toBe(403);
    expect(await capacities(queueId)).toEqual({ queue: 4, rooms: [null, null] });

    const queueAdmin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    expect((await editRoom(roomIds[0]!, 5, queueAdmin)).statusCode).toBe(200);
    expect(await capacities(queueId)).toEqual({ queue: 4, rooms: [5, null] });
  });

  it("refuses values that are not whole numbers from zero, and rooms without a queue", async () => {
    const { queueId, roomIds } = await seedQueue(2);
    for (const value of [-1, 1.5, "3", null]) {
      expect((await editQueue(queueId, value)).statusCode).toBe(400);
    }
    expect((await editRoom(roomIds[0]!, -1)).statusCode).toBe(400);
    const alone = await editRoom(await createRoom(), 3);
    expect(alone.statusCode).toBe(409);
    expect(alone.json().error.details.code).toBe("room_without_queue");
  });

  it("records who changed a room's value and what it was", async () => {
    const { roomIds } = await seedQueue(2);
    await editRoom(roomIds[0]!, 5);
    const { rows } = await pool.query(
      `SELECT actor_id, before, after FROM audit_log
        WHERE entity_type = 'room' AND entity_id = $1 AND action = 'queue_state'`,
      [String(roomIds[0])],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actor_id: adminId,
      before: { room_max_in_waiting_area: null, max_in_waiting_area: 2 },
      after: { room_max_in_waiting_area: 5, max_in_waiting_area: 5 },
    });
  });
});
