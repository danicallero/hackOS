import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import type { StoredDraw } from "../../src/modules/queue/draw.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { setHackingWindow } from "../projects/fixtures.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  historyRows,
  mergeChallengesIntoOneGroup,
  poolRoomToEnterprise,
  queueGroupOf,
} from "./fixtures.js";

/** H29, H30: the draw against the real queues. The rules themselves are in draw-engine.test.ts. */

const getApp = useTestApp();
let app: App;
let adminId: number;

beforeEach(async () => {
  app = await getApp();
  adminId = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
});

const db = async () => (await import("../../src/db/pool.js")).pool;

const post = (url: string, payload: object = {}, userId = adminId) =>
  app.inject({ method: "POST", url, headers: asUser(userId), payload });
const generateAll = (userId = adminId) => post("/api/queue/challenges/enqueue-all", {}, userId);
const redraw = (drawId: number | null) => post("/api/queue/draw/redo", { drawId });
const report = async () =>
  (await app.inject({ method: "GET", url: "/api/queue/draw", headers: asUser(adminId) })).json();

async function submit(repoId: number, challengeIds: number[]) {
  await (await db()).query(
    `INSERT INTO project_challenges (repo_id, challenge_id) SELECT $1, unnest($2::int[])`,
    [repoId, challengeIds],
  );
}

async function teams(count: number, challengeIds: number[]) {
  const repoIds: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const { repoId } = await createRepoWithTeam();
    await submit(repoId, challengeIds);
    repoIds.push(repoId);
  }
  return repoIds;
}

async function lineOf(challengeId: number): Promise<number[]> {
  const { rows } = await (await db()).query(
    `SELECT repo_id FROM queue_entries WHERE challenge_id = $1 AND status = 'waiting' ORDER BY position`,
    [challengeId],
  );
  return rows.map((row) => row.repo_id);
}

async function storedDraw(drawId: number): Promise<StoredDraw> {
  const { rows } = await (await db()).query(`SELECT after FROM audit_log WHERE id = $1`, [drawId]);
  return rows[0].after;
}

describe("drawing every queue", () => {
  it("keeps the seed, the data and the figures, and repeats the same places from them", async () => {
    const first = await createChallenge();
    const second = await createChallenge();
    const both = await teams(4, [first, second]);
    await teams(4, [first]);
    await (await db()).query(
      `UPDATE repos SET presentation_timing_preference = 'early' WHERE id = $1`,
      [both[3]],
    );

    const generated = await generateAll();
    expect(generated.statusCode).toBe(200);
    expect(generated.json()).toMatchObject({ inserted: 12, revived: 0, alreadyQueued: 0 });

    const stored = await storedDraw(generated.json().drawId);
    expect(stored.seed).toMatch(/^[0-9a-f]{32}$/);
    expect(stored.input.wishes.early).toEqual([both[3]]);
    const { inputOfStoredDraw } = await import("../../src/modules/queue/draw.js");
    const { seededDraw } = await import("../../scripts/queue-draw-scenarios.js");
    const again = seededDraw(inputOfStoredDraw(stored), stored.seed);
    for (const challengeId of [first, second])
      expect(again.order.get(await queueGroupOf(challengeId))).toEqual(await lineOf(challengeId));
    expect(again.summary).toEqual(stored.summary);
  });

  it("leaves a rest between the presentations of two projects that share a person", async () => {
    const first = await createChallenge();
    const second = await createChallenge();
    const shared = await createUser();
    const { repoId: one } = await createRepoWithTeam([shared]);
    const { repoId: two } = await createRepoWithTeam([shared, await createUser()]);
    await submit(one, [first]);
    await submit(two, [second]);
    await teams(3, [first]);
    await teams(3, [second]);

    const { drawId } = (await generateAll()).json();
    expect((await storedDraw(drawId)).input.sharedPeople).toEqual([[one, two]]);
    const places = [(await lineOf(first)).indexOf(one), (await lineOf(second)).indexOf(two)];
    // Ten minutes a team, so one place in between is the least that leaves the five of the rest.
    expect(Math.abs(places[0]! - places[1]!)).toBeGreaterThanOrEqual(2);
    expect((await report()).draw).toMatchObject({ tightTeams: 0, longWaitTeams: 0 });
  });

  it("counts a team once in a shared queue (H46)", async () => {
    const { challengeIds } = await createEnterpriseChallenges(2);
    const groupId = await mergeChallengesIntoOneGroup(challengeIds);
    await teams(3, challengeIds);
    const generated = (await generateAll()).json();
    expect(generated.inserted).toBe(6);
    const [queue] = (await report()).draw.queues;
    expect(queue).toMatchObject({ queueGroupId: groupId, teams: 3, minutes: 30 });
    expect(await lineOf(challengeIds[0]!)).toEqual(await lineOf(challengeIds[1]!));
  });

  it("gives real finish times with judging hours, and only minutes without them", async () => {
    const challengeId = await createChallenge();
    await assignChallengeToRoom(await createRoom({ isPaused: true }), challengeId);
    await assignChallengeToRoom(await createRoom({ isPaused: true }), challengeId);
    await teams(4, [challengeId]);
    await (await db()).query(
      `UPDATE queue_settings SET schedule_start_at = '2100-05-10T10:00:00Z',
              schedule_end_at = '2100-05-10T13:00:00Z' WHERE id = 1`,
    );
    const first = (await generateAll()).json();
    const drawn = (await report()).draw;
    expect(drawn).toMatchObject({
      id: first.drawId,
      teams: 4,
      queues: [{ teams: 4, minutes: 20 }],
    });
    expect(drawn.queues[0].finishesAt).toBe("2100-05-10T10:20:00.000Z");
    // H39: the judging desk says the same.
    const { roomPace } = await import("../../src/modules/queue/reads.js");
    const { rows } = await (await db()).query(`SELECT max(id)::int AS id FROM rooms`);
    const desk = await roomPace(rows[0].id);
    expect(desk.estimatedFinishAt).toBe(drawn.queues[0].finishesAt);

    await (await db()).query(
      `UPDATE queue_settings SET schedule_start_at = NULL, schedule_end_at = NULL WHERE id = 1`,
    );
    await redraw(first.drawId);
    expect((await report()).draw.queues).toMatchObject([{ minutes: 20, finishesAt: null }]);
  });

  it("moves nobody when it runs again, and puts new teams at the end", async () => {
    const challengeId = await createChallenge();
    await teams(5, [challengeId]);
    await generateAll();
    const before = await lineOf(challengeId);
    expect((await generateAll()).json()).toMatchObject({
      inserted: 0,
      alreadyQueued: 5,
      drawId: null,
    });
    const added = await teams(2, [challengeId]);
    await generateAll();
    const after = await lineOf(challengeId);
    expect(after.slice(0, 5)).toEqual(before);
    expect(after.slice(5).sort()).toEqual(added.sort());
  });

  it("only lets queue administrators draw", async () => {
    const operator = await createUserWithCapabilities([CAPABILITIES.QUEUE_OPERATE]);
    expect((await generateAll(operator)).statusCode).toBe(403);
    expect((await post("/api/queue/draw/redo", { drawId: null }, operator)).statusCode).toBe(403);
    const read = { method: "GET", url: "/api/queue/draw", headers: asUser(operator) } as const;
    expect((await app.inject(read)).statusCode).toBe(403);
  });
});

describe("drawing one queue", () => {
  it("works around the places of the other queues", async () => {
    const first = await createChallenge();
    const second = await createChallenge();
    const both = await teams(2, [first, second]);
    await teams(4, [first]);
    await teams(4, [second]);
    const generate = async (id: number) =>
      post(`/api/queue/groups/${await queueGroupOf(id)}/generate`);
    await generate(first);
    const fixed = await lineOf(first);
    expect(await lineOf(second)).toEqual([]);

    const { drawId } = (await generate(second)).json();
    expect(await lineOf(first)).toEqual(fixed);
    const line = await lineOf(second);
    for (const repoId of both)
      expect(Math.abs(fixed.indexOf(repoId) - line.indexOf(repoId))).toBeGreaterThanOrEqual(2);
    expect((await storedDraw(drawId)).queueGroupId).toBe(await queueGroupOf(second));
  });

  it("does not fill one challenge in the order of the ids", async () => {
    const challengeId = await createChallenge();
    const ids = await teams(12, [challengeId]);
    const queued = await post(`/api/queue/challenges/${challengeId}/enqueue`);
    expect(queued.json().inserted).toHaveLength(12);
    const line = await lineOf(challengeId);
    // One chance in 479 million of a false alarm.
    expect(line).not.toEqual(ids);
    expect([...line].sort((a, b) => a - b)).toEqual(ids);
  });
});

describe("drawing again", () => {
  async function callNext(roomId: number): Promise<number> {
    const operator = await createUserWithCapabilities([CAPABILITIES.QUEUE_OPERATE]);
    const answer = await post(`/api/queue/rooms/${roomId}/call-next`, {}, operator);
    expect(answer.statusCode).toBe(200);
    const { rows } = await (await db()).query(
      `SELECT id FROM queue_entries WHERE assigned_room_id = $1 AND status = 'called'`,
      [roomId],
    );
    expect(rows).toHaveLength(1);
    return rows[0].id;
  }

  async function drawn(count = 12) {
    const challengeId = await createChallenge();
    const roomId = await createRoom({ maxInWaitingArea: 1 });
    await assignChallengeToRoom(roomId, challengeId);
    await teams(count, [challengeId]);
    const { drawId } = (await generateAll()).json() as { drawId: number };
    return { challengeId, roomId, drawId };
  }

  it("changes the places until the first call, with one history row per team", async () => {
    const { challengeId, drawId } = await drawn();
    const before = await lineOf(challengeId);
    await (await db()).query(`UPDATE queue_entries SET precalled_at = now()`);
    expect(await report()).toMatchObject({ canRedraw: true, draw: { id: drawId, teams: 12 } });

    const again = await redraw(drawId);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ inserted: 0, revived: 0, alreadyQueued: 12 });
    expect(again.json().drawId).toBeGreaterThan(drawId);
    const after = await lineOf(challengeId);
    expect(after).not.toEqual(before);
    expect([...after].sort()).toEqual([...before].sort());

    const { rows } = await (await db()).query(`SELECT id, precalled_at FROM queue_entries`);
    for (const entry of rows) {
      expect(entry.precalled_at).toBeNull();
      expect(await historyRows(entry.id, "queue_redraw")).toHaveLength(1);
    }
  });

  it("is refused once a team has been called, even after it goes back to waiting", async () => {
    const { challengeId, roomId, drawId } = await drawn(3);
    const entryId = await callNext(roomId);
    const refused = await redraw(drawId);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details.code).toBe(ERROR_REASONS.QUEUE_DRAW_STARTED);

    await (await db()).query(
      `UPDATE queue_entries SET status = 'waiting', assigned_room_id = NULL, called_at = NULL WHERE id = $1`,
      [entryId],
    );
    const line = await lineOf(challengeId);
    expect((await redraw(drawId)).statusCode).toBe(409);
    expect(await lineOf(challengeId)).toEqual(line);
    expect(await report()).toMatchObject({
      canRedraw: false,
      plan: null,
      draw: { id: drawId, outdated: false },
    });
  });

  it("is possible after a rehearsal once the queue is cleared", async () => {
    const { challengeId, roomId } = await drawn(3);
    await callNext(roomId);
    await app.inject({
      method: "DELETE",
      url: `/api/queue/groups/${await queueGroupOf(challengeId)}/entries`,
      headers: asUser(adminId),
    });
    expect(await report()).toMatchObject({ canRedraw: false, draw: null });
    const generated = await generateAll();
    expect(generated.json()).toMatchObject({ revived: 3 });
    expect((await redraw(generated.json().drawId)).statusCode).toBe(200);
  });

  it("keeps a team that staff queued by hand without a submitted project", async () => {
    const { challengeId, drawId } = await drawn(3);
    const { repoId } = await createRepoWithTeam();
    await (await db()).query(`UPDATE repos SET submission_status = 'draft' WHERE id = $1`, [
      repoId,
    ]);
    await (await db()).query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, position) VALUES ($1, $2, 'waiting', 4)`,
      [challengeId, repoId],
    );
    expect((await redraw(drawId)).statusCode).toBe(200);
    const line = await lineOf(challengeId);
    expect(line).toHaveLength(4);
    expect(line).toContain(repoId);
  });
});

describe("two things at once", () => {
  it("two operators generate: every team gets one place", async () => {
    const challengeId = await createChallenge();
    const ids = await teams(6, [challengeId]);
    const answers = await Promise.all([generateAll(), generateAll()]);
    expect(answers.map((answer) => answer.statusCode)).toEqual([200, 200]);
    expect(answers.map((answer) => answer.json().inserted).sort()).toEqual([0, 6]);
    expect((await lineOf(challengeId)).sort()).toEqual(ids.sort());
  });

  it("two operators draw again: only the first one counts", async () => {
    const challengeId = await createChallenge();
    await teams(6, [challengeId]);
    const { drawId } = (await generateAll()).json();
    const answers = await Promise.all([redraw(drawId), redraw(drawId)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 409]);
    const refused = answers.find((answer) => answer.statusCode === 409);
    expect(refused?.json().error.details.code).toBe(ERROR_REASONS.QUEUE_DRAW_REPLACED);
  });

  it("draws again with the new data when a wish changes while it runs", async () => {
    const pool = await db();
    const challengeId = await createChallenge();
    const ids = await teams(6, [challengeId]);
    const editor = await pool.connect();
    try {
      await editor.query("BEGIN");
      await editor.query(`UPDATE repos SET presentation_timing_preference = 'late' WHERE id = $1`, [
        ids[0],
      ]);
      const generating = generateAll();
      await expect
        .poll(
          async () =>
            (
              await pool.query(
                `SELECT count(*)::int AS n FROM pg_stat_activity
                  WHERE datname = current_database() AND wait_event_type = 'Lock'`,
              )
            ).rows[0].n,
          { timeout: 5_000 },
        )
        .toBe(1);
      await editor.query("COMMIT");
      const { drawId } = (await generating).json();
      expect((await storedDraw(drawId)).input.wishes.late).toEqual([ids[0]]);
      expect((await lineOf(challengeId)).indexOf(ids[0]!)).toBeGreaterThanOrEqual(4);
    } finally {
      editor.release();
    }
  });
});

describe("when each queue ends with its rooms (H39)", () => {
  const schedule = async (end: string) =>
    (await db()).query(
      `UPDATE queue_settings SET schedule_start_at = '2100-05-10T10:00:00Z',
              schedule_end_at = $1 WHERE id = 1`,
      [`2100-05-10T${end}:00Z`],
    );
  const planOf = async (challengeId: number) => {
    const { plan } = await report();
    const queueGroupId = await queueGroupOf(challengeId);
    return plan.queues.find(
      (queue: { queueGroupId: number }) => queue.queueGroupId === queueGroupId,
    );
  };

  it("is known before the queues are created, with the drafts that can still be submitted", async () => {
    const challengeId = await createChallenge();
    await assignChallengeToRoom(await createRoom(), challengeId);
    const [first] = await teams(6, [challengeId]);
    await setHackingWindow(true);
    await schedule("13:00");
    const before = { teams: 6, rooms: 1, minutes: 60, finishesAt: "2100-05-10T11:00:00.000Z" };
    expect(await report()).toMatchObject({ canRedraw: false, draw: null });
    expect(await planOf(challengeId)).toMatchObject(before);

    await (await db()).query(`UPDATE repos SET submission_status = 'draft' WHERE id = $1`, [first]);
    const closes = (at: string) =>
      db().then((pool) =>
        pool.query(
          `UPDATE editions SET project_submissions_close_at = now() + $1::interval WHERE is_current`,
          [at],
        ),
      );
    await closes("1 hour");
    expect(await planOf(challengeId)).toMatchObject(before);
    await closes("-1 hour");
    expect(await planOf(challengeId)).toMatchObject({ teams: 5, minutes: 50 });

    await generateAll();
    expect(await planOf(challengeId)).toMatchObject({ teams: 5, minutes: 50 });
  });

  it("counts a team once in a shared queue, as a draft, submitted and queued (H46)", async () => {
    const { challengeIds } = await createEnterpriseChallenges(2);
    await mergeChallengesIntoOneGroup(challengeIds);
    await assignChallengeToRoom(await createRoom(), challengeIds[0]!);
    const repoIds = await teams(4, challengeIds);
    await setHackingWindow(true);
    const once = { teams: 4, minutes: 40 };
    await (await db()).query(`UPDATE repos SET submission_status = 'draft' WHERE id = ANY($1)`, [
      repoIds.slice(0, 2),
    ]);
    expect(await planOf(challengeIds[0]!)).toMatchObject(once);
    await (await db()).query(`UPDATE repos SET submission_status = 'submitted'`);
    expect(await planOf(challengeIds[0]!)).toMatchObject(once);
    await generateAll();
    expect(await planOf(challengeIds[0]!)).toMatchObject(once);
    expect((await report()).plan.queues).toHaveLength(1);
  });

  it("says which queue has no room, and the rooms its company has free", async () => {
    const [challengeId] = (await createEnterpriseChallenges(1)).challengeIds;
    await teams(2, [challengeId!]);
    expect(await planOf(challengeId!)).toMatchObject({ rooms: 0, freeRooms: 0 });
    const { rows } = await (await db()).query(
      `SELECT enterprise_id FROM queue_groups WHERE id = $1`,
      [await queueGroupOf(challengeId!)],
    );
    await poolRoomToEnterprise(await createRoom(), rows[0].enterprise_id);
    expect(await planOf(challengeId!)).toMatchObject({ rooms: 0, freeRooms: 1 });
  });

  it("says how many rooms would end in time, and that none would without time for a turn", async () => {
    const challengeId = await createChallenge();
    await assignChallengeToRoom(await createRoom(), challengeId);
    await teams(9, [challengeId]);
    await schedule("11:30");
    expect(await planOf(challengeId)).toMatchObject({ endsLate: false, roomsNeeded: null });
    await schedule("10:30");
    expect(await planOf(challengeId)).toMatchObject({ endsLate: true, roomsNeeded: 3 });
    await schedule("10:05");
    expect(await planOf(challengeId)).toMatchObject({ endsLate: true, roomsNeeded: null });
  });

  it("names the queue everybody waits for, be it the general one or not", async () => {
    const general = await createChallenge();
    const optional = await createChallenge();
    for (const _ of [1, 2, 3]) await assignChallengeToRoom(await createRoom(), general);
    await assignChallengeToRoom(await createRoom(), optional);
    await teams(8, [general, optional]);
    await teams(1, [general]);
    expect((await report()).plan.last).toEqual({
      queueGroupId: await queueGroupOf(optional),
      roomsToCatchUp: 3,
    });
    await assignChallengeToRoom(await createRoom(), optional);
    expect((await report()).plan.last).toBeNull();
  });

  it("works out the figures of the draw again when a room is added", async () => {
    const general = await createChallenge();
    const optional = await createChallenge();
    await assignChallengeToRoom(await createRoom(), general);
    await assignChallengeToRoom(await createRoom(), optional);
    await teams(3, [general, optional]);
    await teams(17, [general]);
    await (await db()).query(`UPDATE repos SET presentation_timing_preference = 'late'`);
    const { drawId } = (await generateAll()).json();
    const drawn = (await report()).draw;
    expect(drawn).toMatchObject({ id: drawId, outdated: false });
    const line = await lineOf(general);

    for (const _ of [1, 2, 3]) await assignChallengeToRoom(await createRoom(), general);
    const changed = await report();
    expect(changed).toMatchObject({ canRedraw: true, draw: { id: drawId, outdated: true } });
    expect(changed.draw.wishes.met).not.toBe(drawn.wishes.met);
    expect(await planOf(general)).toMatchObject({ rooms: 4, minutes: 50 });
    expect(await lineOf(general)).toEqual(line);
    expect((await storedDraw(drawId)).summary.wishes).toEqual(drawn.wishes);

    await redraw(drawId);
    expect((await report()).draw).toMatchObject({ outdated: false });
  });

  it("does not say that the rooms changed when only one queue was drawn", async () => {
    const first = await createChallenge();
    const second = await createChallenge();
    await assignChallengeToRoom(await createRoom(), first);
    await assignChallengeToRoom(await createRoom(), second);
    await teams(3, [first, second]);
    for (const challengeId of [first, second]) {
      await post(`/api/queue/groups/${await queueGroupOf(challengeId)}/generate`);
      expect((await report()).draw).toMatchObject({ outdated: false });
    }
  });
});
