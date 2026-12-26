import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignQueueGroupToRoom,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  getEntry,
  queueGroupOf,
} from "./fixtures.js";

/** H29, H35, H46: calling into a room while it is paused or moved, now that all of it is one row. */

const getApp = useTestApp();
let app: App;
let adminId: number;

beforeEach(async () => {
  app = await getApp();
  adminId = await createUserWithCapabilities([
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.QUEUE_OPERATE,
    CAPABILITIES.JUDGE_PANEL,
  ]);
});

const db = async () => (await import("../../src/db/pool.js")).pool;

const request = (method: "POST" | "PUT" | "PATCH", url: string, payload: object = {}) =>
  app.inject({ method, url, headers: asUser(adminId), payload });

/** One company with two queues; the room serves the first. */
async function twoQueues() {
  const { challengeIds, enterpriseId } = await createEnterpriseChallenges(2);
  const queues = await Promise.all(challengeIds.map(queueGroupOf));
  const roomId = await createRoom({ maxInWaitingArea: 1 });
  await assignQueueGroupToRoom(roomId, queues[0]!);
  const entries = [];
  for (const challengeId of challengeIds) {
    entries.push(await enqueueRepo(challengeId, (await createRepoWithTeam()).repoId, 1));
  }
  return { enterpriseId, challengeIds, queues, roomId, entries };
}

/** Starts each action once the one before it waits for the room, then lets them go in that order. */
async function inOrderBehindTheRoom(roomId: number, actions: Array<() => Promise<unknown>>) {
  const pool = await db();
  const blocker = await pool.connect();
  const started: Promise<unknown>[] = [];
  try {
    await blocker.query("BEGIN");
    await blocker.query("SELECT 1 FROM rooms WHERE id = $1 FOR UPDATE", [roomId]);
    for (const action of actions) {
      started.push(action());
      await expect
        .poll(
          async () =>
            (
              await pool.query(
                `SELECT count(*)::int AS n FROM pg_stat_activity
                  WHERE datname = current_database() AND wait_event_type = 'Lock'`,
              )
            ).rows[0].n,
          { interval: 10, timeout: 5000 },
        )
        .toBeGreaterThanOrEqual(started.length);
    }
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
  }
  return Promise.all(started);
}

describe("a room that changes while it calls", () => {
  it("calls nobody once the pause got there first", async () => {
    const { roomId, entries } = await twoQueues();
    const { topUpRoom } = await import("../../src/modules/queue/pump.js");
    await inOrderBehindTheRoom(roomId, [
      () => request("POST", `/api/queue/rooms/${roomId}/pause`),
      () => topUpRoom(roomId),
    ]);
    expect((await getEntry(entries[0]!)).status).toBe("waiting");
  });

  it("never calls a team of the queue the room has just left", async () => {
    const { roomId, entries, queues } = await twoQueues();
    const [moved, called] = (await inOrderBehindTheRoom(roomId, [
      () => request("PUT", `/api/queue/groups/${queues[1]}/rooms`, { roomIds: [roomId] }),
      () => request("POST", `/api/queue/rooms/${roomId}/call-next`),
    ])) as Array<Awaited<ReturnType<typeof request>>>;
    expect(moved?.statusCode, moved?.body).toBe(200);
    expect([200, 409]).toContain(called?.statusCode);
    expect((await getEntry(entries[0]!)).status).toBe("waiting");
  });

  it("survives pauses, moves, calls, merges and the pump all at once", async () => {
    const pool = await db();
    const { pumpTick } = await import("../../src/modules/queue/pump.js");
    const { challengeIds, enterpriseId } = await createEnterpriseChallenges(3);
    const queues = await Promise.all(challengeIds.map(queueGroupOf));
    const roomIds: number[] = [];
    for (let i = 0; i < 4; i++) {
      const roomId = await createRoom({ maxInWaitingArea: 2 });
      await assignQueueGroupToRoom(roomId, queues[i % 3]!);
      roomIds.push(roomId);
    }
    for (let team = 1; team <= 12; team++) {
      const { repoId } = await createRepoWithTeam();
      for (const challengeId of challengeIds) await enqueueRepo(challengeId, repoId, team);
    }

    const answers: Array<{ statusCode: number; body: string }> = [];
    const send = async (...call: Parameters<typeof request>) => {
      answers.push(await request(...call));
    };
    for (let round = 0; round < 12; round++) {
      const room = (offset: number) => roomIds[(round + offset) % roomIds.length]!;
      const { rows: active } = await pool.query(
        `SELECT id, status FROM queue_entries WHERE status IN ('called', 'in_room') ORDER BY id`,
      );
      const queue = await queueGroupOf(challengeIds[round % 3]!);
      await Promise.all([
        pumpTick(),
        send("POST", `/api/queue/rooms/${room(0)}/pause`),
        send("POST", `/api/queue/rooms/${room(1)}/resume`),
        send("POST", `/api/queue/rooms/${room(0)}/call-next`),
        send("POST", `/api/queue/rooms/${room(2)}/call-next`),
        send("PUT", `/api/queue/groups/${queue}/rooms`, { roomIds: [room(0), room(3)] }),
        send("PATCH", `/api/queue/rooms/${room(2)}/state`, { maxInWaitingArea: round % 4 }),
        send("POST", `/api/queue/rooms/${room(3)}/enterprise`, { enterpriseId }),
        ...active.map((entry) =>
          send(
            "POST",
            `/api/queue/entries/${entry.id}/${entry.status === "called" ? "bring-in" : "requeue"}`,
            { position: "bottom" },
          ),
        ),
        pumpTick(),
        ...(round === 6
          ? [
              send("POST", `/api/enterprises/${enterpriseId}/queue-groups/merge`, {
                challengeIds: challengeIds.slice(0, 2),
                displayName: "Together",
              }),
            ]
          : []),
      ]);
    }
    // A deadlock or a broken constraint would be a 500; a busy or moved team is a 409.
    const failed = answers.filter((a) => a.statusCode >= 300 && a.statusCode !== 409);
    expect(failed.map((a) => a.body)).toEqual([]);
    expect(answers.filter((answer) => answer.statusCode < 300).length).toBeGreaterThan(60);
    const { rows: broken } = await pool.query(
      `SELECT rm.id FROM rooms rm LEFT JOIN queue_groups qg ON qg.id = rm.queue_group_id
        WHERE rm.queue_group_id IS NOT NULL AND qg.enterprise_id IS DISTINCT FROM rm.enterprise_id
       UNION ALL
       SELECT repo_id FROM queue_entries WHERE status IN ('called', 'in_room', 'presenting')
        GROUP BY repo_id HAVING count(*) > 1`,
    );
    expect(broken).toEqual([]);
  }, 60_000);
});
