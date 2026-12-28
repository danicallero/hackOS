import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { PoolClient } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  getEntry,
  historyRows,
} from "./fixtures.js";

/** docs/product/rules.md §2: parallel operators produce exactly one winner and explicit 409s. */

const getApp = useTestApp();
let app: App;
let operatorId: number;
let judgeId: number;

beforeEach(async () => {
  app = await getApp();
  operatorId = await createUserWithCapabilities([CAPABILITIES.QUEUE_OPERATE]);
  judgeId = await createUserWithCapabilities([CAPABILITIES.JUDGE_PANEL]);
});

async function setup(maxInWaitingArea = 1) {
  const challengeId = await createChallenge();
  const roomId = await createRoom({ maxInWaitingArea });
  await assignChallengeToRoom(roomId, challengeId);
  return { challengeId, roomId };
}

/** One room per repo, racing to call it. */
async function expectOneCallAcrossRooms(repoA: number, repoB: number): Promise<void> {
  const sides: { roomId: number; entryId: number }[] = [];
  for (const repoId of [repoA, repoB]) {
    const { challengeId, roomId } = await setup();
    sides.push({ roomId, entryId: await enqueueRepo(challengeId, repoId, 1) });
  }

  const responses = await Promise.all(
    sides.map(({ roomId }) =>
      app.inject({
        method: "POST",
        url: `/api/queue/rooms/${roomId}/call-next`,
        headers: asUser(operatorId),
        payload: {},
      }),
    ),
  );
  expect(responses.map((response) => response.statusCode)).toEqual([200, 200]);
  expect(responses.filter((response) => response.json().called)).toHaveLength(1);

  const entries = await Promise.all(sides.map(({ entryId }) => getEntry(entryId)));
  expect(entries.map((entry) => entry.status).sort()).toEqual(["called", "waiting"]);
}

describe("concurrent transitions: exactly one winner", () => {
  it.each([
    "called",
    "in_room",
    "presenting",
  ])("H30 skips a shared member already %s in the destination room", async (status) => {
    const { challengeId, roomId } = await setup(3);
    const { createUser } = await import("../helpers.js");
    const { pool } = await import("../../src/db/pool.js");
    const shared = await createUser();
    const { repoId: firstRepo } = await createRepoWithTeam([shared]);
    const { repoId: secondRepo } = await createRepoWithTeam([shared]);
    const first = await enqueueRepo(challengeId, firstRepo, 1);
    const second = await enqueueRepo(challengeId, secondRepo, 2);
    await pool.query("UPDATE queue_entries SET status = $1, assigned_room_id = $2 WHERE id = $3", [
      status,
      roomId,
      first,
    ]);
    const { callNextForRoom } = await import("../../src/modules/queue/service.js");
    expect(await callNextForRoom(operatorId, roomId)).toBeNull();
    expect((await getEntry(second)).status).toBe("waiting");
    expect(await historyRows(second)).toHaveLength(0);
  });

  it("two simultaneous call_next with capacity 1: one 200, one 409, one history row", async () => {
    const { challengeId, roomId } = await setup(1);
    const { repoId } = await createRepoWithTeam();
    const entryId = await enqueueRepo(challengeId, repoId, 1);

    const [a, b] = await Promise.all([
      app.inject({
        method: "POST",
        url: `/api/queue/rooms/${roomId}/call-next`,
        headers: asUser(operatorId),
        payload: {},
      }),
      app.inject({
        method: "POST",
        url: `/api/queue/rooms/${roomId}/call-next`,
        headers: asUser(operatorId),
        payload: {},
      }),
    ]);

    const statuses = [a.statusCode, b.statusCode].sort();
    expect(statuses).toEqual([200, 409]);

    expect((await getEntry(entryId)).status).toBe("called");
    expect(await historyRows(entryId)).toHaveLength(1);
  });

  it("two operators bring different teams into the same room: one winner (one_active_per_room)", async () => {
    const { challengeId, roomId } = await setup(2);
    const { repoId: r1 } = await createRepoWithTeam();
    const { repoId: r2 } = await createRepoWithTeam();
    const e1 = await enqueueRepo(challengeId, r1, 1);
    const e2 = await enqueueRepo(challengeId, r2, 2);
    const call = () =>
      app.inject({
        method: "POST",
        url: `/api/queue/rooms/${roomId}/call-next`,
        headers: asUser(operatorId),
        payload: {},
      });
    await call();
    await call();

    const [a, b] = await Promise.all([
      app.inject({
        method: "POST",
        url: `/api/queue/entries/${e1}/bring-in`,
        headers: asUser(judgeId),
        payload: {},
      }),
      app.inject({
        method: "POST",
        url: `/api/queue/entries/${e2}/bring-in`,
        headers: asUser(judgeId),
        payload: {},
      }),
    ]);

    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM queue_entries WHERE assigned_room_id = $1 AND status = 'in_room'`,
      [roomId],
    );
    expect(rows[0].n).toBe(1);
  });

  it("two simultaneous no_show on the same entry: single winner, single ladder bump", async () => {
    const { challengeId, roomId } = await setup(1);
    const { repoId } = await createRepoWithTeam();
    const { repoId: refillRepoId } = await createRepoWithTeam();
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    // Keep the auto-refill from re-calling the no-show entry before the losing request locks
    // its row.
    await enqueueRepo(challengeId, refillRepoId, 2);
    await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomId}/call-next`,
      headers: asUser(operatorId),
      payload: {},
    });

    const [a, b] = await Promise.all([
      app.inject({
        method: "POST",
        url: `/api/queue/entries/${entryId}/no-show`,
        headers: asUser(operatorId),
        payload: {},
      }),
      app.inject({
        method: "POST",
        url: `/api/queue/entries/${entryId}/no-show`,
        headers: asUser(operatorId),
        payload: {},
      }),
    ]);

    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
    const entry = await getEntry(entryId);
    expect(entry.call_count).toBe(1);
    expect(await historyRows(entryId, "no_show")).toHaveLength(1);
  });

  it("H30 under parallelism: two rooms racing for teams that share a member -> only one gets called", async () => {
    const { createUser } = await import("../helpers.js");
    const shared = await createUser();
    const { repoId: rA } = await createRepoWithTeam([shared]);
    const { repoId: rB } = await createRepoWithTeam([shared]);
    await expectOneCallAcrossRooms(rA, rB);
  });

  it("H30 backstop: same repo entered in two challenges with NO resolvable members -> only one gets called", async () => {
    // H30, GH-525: a repo with no resolvable members must still be called only once.
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(`INSERT INTO repos (name) VALUES ($1) RETURNING id`, [
      `repo-no-members-${crypto.randomUUID().slice(0, 8)}`,
    ]);
    const repoId = rows[0].id;

    await expectOneCallAcrossRooms(repoId, repoId);

    const { rows: activeRows } = await pool.query(
      `SELECT count(*)::int AS n FROM queue_entries WHERE repo_id = $1 AND status IN ('called','in_room','presenting')`,
      [repoId],
    );
    expect(activeRows[0].n).toBe(1);
  });
});

describe("call_next while another transaction holds the queue (H29, H30)", () => {
  const callNext = (roomId: number) =>
    app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomId}/call-next`,
      headers: asUser(operatorId),
      payload: {},
    });

  async function untilSomeoneWaitsFor(holder: PoolClient): Promise<void> {
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await holder.query(`SELECT pg_backend_pid() AS pid`);
    await vi.waitFor(
      async () => {
        const blocked = await pool.query(
          `SELECT 1 FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))`,
          [rows[0].pid],
        );
        expect(blocked.rowCount).toBeGreaterThan(0);
      },
      { timeout: 5_000 },
    );
  }

  async function queueOfTeams(challengeId: number, repoIds: number[]): Promise<number[]> {
    const entryIds: number[] = [];
    for (const [index, repoId] of repoIds.entries()) {
      entryIds.push(await enqueueRepo(challengeId, repoId, index + 1));
    }
    return entryIds;
  }

  it("two rooms of one queue calling at once each get a team", async () => {
    const { challengeId, roomId } = await setup();
    const otherRoomId = await createRoom({ maxInWaitingArea: 1 });
    await assignChallengeToRoom(otherRoomId, challengeId);
    const { repoId: r1 } = await createRepoWithTeam();
    const { repoId: r2 } = await createRepoWithTeam();
    const entryIds = await queueOfTeams(challengeId, [r1, r2]);

    const responses = await Promise.all([callNext(roomId), callNext(otherRoomId)]);

    expect(responses.map((response) => response.json().entry?.id).sort()).toEqual(
      [...entryIds].sort(),
    );
  });

  it("waits for a transition in the same queue and calls from the order it leaves", async () => {
    const { challengeId, roomId } = await setup();
    const { repoId: r1 } = await createRepoWithTeam();
    const { repoId: r2 } = await createRepoWithTeam();
    const [first, second] = await queueOfTeams(challengeId, [r1, r2]);
    const { withTransaction } = await import("../../src/db/pool.js");
    const { lockEntry } = await import("../../src/modules/queue/internal.js");
    const { placeEntry } = await import("../../src/modules/queue/ordering.js");

    const call = await withTransaction(async (client) => {
      await lockEntry(client, first!);
      const pending = callNext(roomId).then((response) => response);
      await untilSomeoneWaitsFor(client);
      await placeEntry(client, challengeId, first!, "bottom");
      return { pending };
    });

    expect((await call.pending).json().entry?.id).toBe(second);
  });

  it("calls a team whose project row is locked by unrelated work", async () => {
    const { challengeId, roomId } = await setup();
    const { repoId } = await createRepoWithTeam();
    const [entryId] = await queueOfTeams(challengeId, [repoId]);
    const { withTransaction } = await import("../../src/db/pool.js");

    const response = await withTransaction(async (client) => {
      await client.query(`SELECT id FROM repos WHERE id = $1 FOR KEY SHARE`, [repoId]);
      return callNext(roomId);
    });

    expect(response.json().entry?.id).toBe(entryId);
  });

  it("keeps no H30 lock of a team it passed over", async () => {
    const { challengeId, roomId } = await setup();
    const elsewhere = await setup();
    const { repoId: busyRepo } = await createRepoWithTeam();
    const { repoId: freeRepo } = await createRepoWithTeam();
    const [, free] = await queueOfTeams(challengeId, [busyRepo, freeRepo]);
    await enqueueRepo(elsewhere.challengeId, busyRepo, 1);
    expect((await callNext(elsewhere.roomId)).json().called).toBe(true);
    const { withTransaction } = await import("../../src/db/pool.js");
    const { findBusyMemberEntry } = await import("../../src/modules/queue/guard.js");

    const call = await withTransaction(async (client) => {
      await findBusyMemberEntry(client, freeRepo);
      const pending = callNext(roomId).then((response) => response);
      await untilSomeoneWaitsFor(client);
      await client.query(`SET LOCAL lock_timeout = '1s'`);
      await findBusyMemberEntry(client, busyRepo);
      return { pending };
    });

    expect((await call.pending).json().entry?.id).toBe(free);
  });
});

describe("idempotent replay", () => {
  it("same Idempotency-Key replays the stored response without re-executing", async () => {
    const { challengeId, roomId } = await setup(5);
    const { repoId: r1 } = await createRepoWithTeam();
    const { repoId: r2 } = await createRepoWithTeam();
    const e1 = await enqueueRepo(challengeId, r1, 1);
    await enqueueRepo(challengeId, r2, 2);

    const key = `call-next-${crypto.randomUUID()}`;
    const first = await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomId}/call-next`,
      headers: { ...asUser(operatorId), "idempotency-key": key },
      payload: {},
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().entry.id).toBe(e1);

    const replay = await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomId}/call-next`,
      headers: { ...asUser(operatorId), "idempotency-key": key },
      payload: {},
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.headers["idempotency-replayed"]).toBe("true");
    expect(replay.json().entry.id).toBe(e1);

    expect(await historyRows(e1, "call_next")).toHaveLength(1);
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM queue_entries WHERE challenge_id = $1 AND status = 'called'`,
      [challengeId],
    );
    expect(rows[0].n).toBe(1);
  });

  it("transition endpoints replay too (bring-in)", async () => {
    const { challengeId, roomId } = await setup(1);
    const { repoId } = await createRepoWithTeam();
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomId}/call-next`,
      headers: asUser(operatorId),
      payload: {},
    });

    const key = `bring-in-${crypto.randomUUID()}`;
    const doBringIn = () =>
      app.inject({
        method: "POST",
        url: `/api/queue/entries/${entryId}/bring-in`,
        headers: { ...asUser(judgeId), "idempotency-key": key },
        payload: {},
      });
    const first = await doBringIn();
    expect(first.statusCode).toBe(200);
    const replay = await doBringIn();
    expect(replay.statusCode).toBe(200);
    expect(replay.headers["idempotency-replayed"]).toBe("true");
    expect(await historyRows(entryId, "bring_in")).toHaveLength(1);
  });
});
