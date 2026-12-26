import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignQueueGroupToRoom,
  createChallenge,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  getEntry,
  mergeChallengesIntoOneGroup,
  queueGroupOf,
} from "./fixtures.js";

/** H32, H38, H39: minutes until each team is called. Defaults: 8 min talk + 2 min setup. */

const getApp = useTestApp();

beforeEach(async () => {
  await judgingWindow(-60, null);
});

async function judgingWindow(startsInMinutes: number | null, endsInMinutes: number | null) {
  await pool.query(
    `UPDATE queue_settings
        SET schedule_start_at = now() + make_interval(secs => $1::float8 * 60),
            schedule_end_at = now() + make_interval(secs => $2::float8 * 60),
            pre_call_notification_eta_minutes = 10
      WHERE id = 1`,
    [startsInMinutes, endsInMinutes],
  );
}

type Team = { repoId: number; memberId: number; entryId: number };

async function enqueueTeam(challengeId: number, position: number): Promise<Team> {
  const { repoId, memberIds } = await createRepoWithTeam();
  const entryId = await enqueueRepo(challengeId, repoId, position);
  return { repoId, memberId: memberIds[0]!, entryId };
}

async function queueOf(options: {
  teams: number;
  rooms?: number;
  capacity?: number;
  paused?: boolean;
}) {
  const challengeId = await createChallenge();
  const groupId = await queueGroupOf(challengeId);
  const rooms: number[] = [];
  for (let i = 0; i < (options.rooms ?? 1); i++) {
    const room = await createRoom({
      maxInWaitingArea: options.capacity ?? 0,
      isPaused: options.paused ?? false,
    });
    await assignQueueGroupToRoom(room, groupId);
    rooms.push(room);
  }
  const teams: Team[] = [];
  for (let i = 1; i <= options.teams; i++) teams.push(await enqueueTeam(challengeId, i));
  return { challengeId, groupId, rooms, teams };
}

type Stage = "called" | "in_room" | "presenting" | "completed";

/** Sets a team's stage as the transitions leave it, `minutes` after it reached it. */
async function put(team: Team, stage: Stage, roomId: number, minutes = 0) {
  const entered = stage === "called" ? null : stage === "in_room" ? minutes : minutes + 2;
  await pool.query(
    `UPDATE queue_entries
        SET status = $2::queue_status, assigned_room_id = $3, position = NULL,
            called_at = now() - make_interval(secs => ($4::float8 + 5) * 60),
            room_entered_at = now() - make_interval(secs => $5::float8 * 60),
            presentation_started_at = CASE WHEN $2 IN ('presenting', 'completed')
              THEN now() - make_interval(secs => $4::float8 * 60) END,
            completed_at = CASE WHEN $2 = 'completed' THEN now() END
      WHERE id = $1`,
    [team.entryId, stage, roomId, minutes, entered],
  );
  await pool.query(
    `INSERT INTO queue_history (queue_entry_id, previous_status, new_status, action)
     VALUES ($1, 'waiting', 'called', 'call_next')`,
    [team.entryId],
  );
}

const pauseRoom = (roomId: number) =>
  pool.query(`UPDATE room_queue_state SET is_paused = true WHERE room_id = $1`, [roomId]);

/** The waits of the teams still in the queue, in order. */
async function waits(roomId: number): Promise<Array<number | null>> {
  const { roomView } = await import("../../src/modules/queue/reads.js");
  return (await roomView(roomId)).next.map((entry) => entry.eta_minutes);
}

async function minutesToFinish(roomId: number): Promise<number> {
  const { roomPace } = await import("../../src/modules/queue/reads.js");
  return Math.round((await roomPace(roomId)).requiredMinutes);
}

describe("before judging starts", () => {
  it("counts from the start time with one room", async () => {
    await judgingWindow(30, null);
    const { rooms } = await queueOf({ teams: 4, capacity: 1, paused: true });
    expect(await waits(rooms[0]!)).toEqual([30, 30, 40, 50]);
    expect(await minutesToFinish(rooms[0]!)).toBe(30 + 4 * 10);
  });

  it("counts every room that serves the queue, though none is open yet", async () => {
    await judgingWindow(30, null);
    const { rooms } = await queueOf({ teams: 8, rooms: 3, paused: true });
    expect(await waits(rooms[0]!)).toEqual([30, 30, 30, 40, 40, 40, 50, 50]);
    expect(await minutesToFinish(rooms[0]!)).toBe(30 + 3 * 10);
  });

  it("keeps one full slot before the first call when no start time is set", async () => {
    await judgingWindow(null, null);
    const one = await queueOf({ teams: 3, capacity: 2, paused: true });
    expect(await waits(one.rooms[0]!)).toEqual([10, 20, 30]);
    expect(await minutesToFinish(one.rooms[0]!)).toBe(30);
    const three = await queueOf({ teams: 4, rooms: 3, paused: true });
    expect(await waits(three.rooms[0]!)).toEqual([10, 10, 10, 20]);
  });

  it("gives no wait once the start time passes, until a room opens", async () => {
    await judgingWindow(-5, null);
    const { rooms } = await queueOf({ teams: 4, rooms: 2, paused: true });
    expect(await waits(rooms[0]!)).toEqual([null, null, null, null]);
    expect(await minutesToFinish(rooms[0]!)).toBe(20);
    await pool.query(`UPDATE room_queue_state SET is_paused = false WHERE room_id = $1`, [
      rooms[1],
    ]);
    expect(await waits(rooms[0]!)).toEqual([0, 0, 10, 10]);
  });

  it("ignores calls of an earlier day or before the start time", async () => {
    await judgingWindow(null, null);
    const { rooms, teams } = await queueOf({ teams: 5, rooms: 2, paused: true });
    await put(teams[0]!, "completed", rooms[0]!, 8);
    await pool.query(`UPDATE queue_history SET created_at = now() - interval '2 days'`);
    expect(await waits(rooms[0]!)).toEqual([10, 10, 20, 20]);
    await judgingWindow(-5, null);
    expect(await waits(rooms[0]!)).toEqual([null, null, null, null]);
  });

  it("compares the schedule with the time from the start, not from now", async () => {
    await judgingWindow(600, 620);
    const { rooms } = await queueOf({ teams: 6, paused: true });
    const { roomPace } = await import("../../src/modules/queue/reads.js");
    const pace = await roomPace(rooms[0]!);
    expect(pace.insufficientTime).toBe(true);
    expect(pace.effectiveMinutesPerTeam).toBeCloseTo(20 / 6 - 2, 1);
  });
});

describe("rooms paused in the middle", () => {
  it("adds no capacity for a paused room", async () => {
    const { rooms, teams } = await queueOf({ teams: 4, rooms: 2 });
    await put(teams[0]!, "completed", rooms[0]!, 8);
    expect(await waits(rooms[0]!)).toEqual([0, 0, 10]);
    await pauseRoom(rooms[1]!);
    expect(await waits(rooms[0]!)).toEqual([0, 10, 20]);
  });

  it("gives each team a full slot while every room is paused", async () => {
    await judgingWindow(-60, null);
    const { rooms, teams } = await queueOf({ teams: 4, rooms: 3, capacity: 2 });
    await put(teams[0]!, "completed", rooms[0]!, 8);
    for (const room of rooms) await pauseRoom(room);
    expect(await waits(rooms[0]!)).toEqual([10, 20, 30]);
  });

  it("still knows judging started when the only called team went back to the queue", async () => {
    const { rooms, teams } = await queueOf({ teams: 4, rooms: 2, capacity: 1 });
    const app = await getApp();
    const admin = await createUserWithCapabilities([
      CAPABILITIES.QUEUE_OPERATE,
      CAPABILITIES.QUEUE_ADMIN,
    ]);
    const post = (url: string) =>
      app.inject({ method: "POST", url, headers: asUser(admin), payload: {} });
    expect((await post(`/api/queue/rooms/${rooms[0]}/call-next`)).statusCode).toBe(200);
    for (const room of rooms) {
      expect((await post(`/api/queue/rooms/${room}/pause`)).statusCode).toBeLessThan(300);
    }
    expect((await getEntry(teams[0]!.entryId)).status).toBe("waiting");
    expect(await waits(rooms[0]!)).toEqual([10, 20, 30, 40]);
  });
});

describe("the team in the room", () => {
  it.each([
    ["just started", 0, [8, 18, 28]],
    ["half way", 4, [4, 14, 24]],
    ["at its time", 8, [0, 10, 20]],
    ["well over time", 25, [0, 10, 20]],
  ])("counts what it has left when %s", async (_label, minutes, expected) => {
    const { rooms, teams } = await queueOf({ teams: 4 });
    await put(teams[0]!, "presenting", rooms[0]!, minutes);
    expect(await waits(rooms[0]!)).toEqual(expected);
    expect(await minutesToFinish(rooms[0]!)).toBe(expected[2]! + 10);
  });

  it("counts the setup still to do, and stops with a paused timer", async () => {
    const { rooms, teams } = await queueOf({ teams: 2 });
    await put(teams[0]!, "in_room", rooms[0]!, 1);
    expect(await waits(rooms[0]!)).toEqual([9]);
    await put(teams[0]!, "in_room", rooms[0]!, 6);
    expect(await waits(rooms[0]!)).toEqual([8]);
    await put(teams[0]!, "presenting", rooms[0]!, 20);
    await pool.query(
      `UPDATE queue_entries SET presentation_paused_at = now() - interval '17 minutes' WHERE id = $1`,
      [teams[0]!.entryId],
    );
    expect(await waits(rooms[0]!)).toEqual([5]);
  });

  it("frees each room at its own time", async () => {
    const { rooms, teams } = await queueOf({ teams: 6, rooms: 2 });
    await put(teams[0]!, "presenting", rooms[0]!, 2);
    await put(teams[1]!, "presenting", rooms[1]!, 7);
    expect(await waits(rooms[0]!)).toEqual([1, 6, 11, 16]);
  });
});

describe("the teams at the door", () => {
  it.each([
    [0, [14, 24, 34]],
    [1, [4, 14, 24]],
    [3, [0, 0, 4]],
  ])("calls the next team when a place frees, with capacity %i", async (capacity, expected) => {
    const { rooms, teams } = await queueOf({ teams: 5, capacity });
    await put(teams[0]!, "presenting", rooms[0]!, 4);
    await put(teams[1]!, "called", rooms[0]!);
    expect(await waits(rooms[0]!)).toEqual(expected);
  });

  it("does not move the others when the door team enters or the next one is called", async () => {
    const { rooms, teams } = await queueOf({ teams: 5, capacity: 1 });
    await put(teams[0]!, "presenting", rooms[0]!, 12);
    await put(teams[1]!, "called", rooms[0]!);
    expect(await waits(rooms[0]!)).toEqual([0, 10, 20]);
    await pool.query(`UPDATE queue_entries SET status = 'cancelled' WHERE id = $1`, [
      teams[0]!.entryId,
    ]);
    await put(teams[1]!, "in_room", rooms[0]!);
    expect(await waits(rooms[0]!)).toEqual([0, 10, 20]);
    await put(teams[2]!, "called", rooms[0]!);
    expect(await waits(rooms[0]!)).toEqual([10, 20]);
  });
});

describe("the learned average", () => {
  it.each([
    [0, 10],
    [5, (5 * 8 + 5 * 12) / 10 + 2],
    [20, (5 * 8 + 20 * 12) / 25 + 2],
  ])("spaces the calls by it after %i teams", async (judged, cycle) => {
    const { challengeId, rooms } = await queueOf({ teams: 3 });
    for (let i = 0; i < judged; i++) {
      await put(await enqueueTeam(challengeId, 90), "completed", rooms[0]!, 12);
    }
    expect(await waits(rooms[0]!)).toEqual([0, Math.round(cycle), Math.round(2 * cycle)]);
  });
});

describe("one number for everyone", () => {
  async function everyReader(team: Team, roomId: number) {
    const { publicRoomViews, myQueueStatus, repoChallenges, roomView } = await import(
      "../../src/modules/queue/reads.js"
    );
    const inView = (view: { next: Array<Record<string, unknown> | null> }) =>
      view.next.find((entry) => entry?.repo_id === team.repoId)?.eta_minutes;
    return {
      staff: inView(await roomView(roomId)),
      tv: inView((await publicRoomViews()).find((view) => view.room.id === roomId)!),
      participant: (await myQueueStatus(team.memberId))[0]?.etaMinutes,
      teamSearch: (await repoChallenges(team.repoId))[0]?.eta_minutes,
    };
  }

  it("is the same for staff, TV, participant and team search in a joint queue, in order", async () => {
    await judgingWindow(-60, 600);
    const { challengeIds } = await createEnterpriseChallenges(2);
    const groupId = await mergeChallengesIntoOneGroup(challengeIds);
    const rooms: number[] = [];
    for (const capacity of [0, 1, 3]) {
      const room = await createRoom({ maxInWaitingArea: capacity });
      await assignQueueGroupToRoom(room, groupId);
      rooms.push(room);
    }
    const teams: Team[] = [];
    for (let i = 0; i < 12; i++) teams.push(await enqueueTeam(challengeIds[i % 2]!, i + 1));
    await enqueueRepo(challengeIds[1]!, teams[4]!.repoId, 30);
    await put(teams[0]!, "presenting", rooms[0]!, 3);
    await put(teams[1]!, "presenting", rooms[1]!, 30);
    await put(teams[2]!, "called", rooms[1]!);

    const shown: number[] = [];
    for (const team of teams.slice(3)) {
      const read = await everyReader(team, rooms[0]!);
      expect(new Set(Object.values(read)).size, JSON.stringify(read)).toBe(1);
      shown.push(read.staff as number);
    }
    expect(shown).toEqual([0, 0, 0, 0, 0, 5, 10, 10, 15]);
    expect(await minutesToFinish(rooms[0]!)).toBeGreaterThanOrEqual(shown.at(-1)!);
  });

  it("gives a team in several queues the wait of each", async () => {
    const slow = await queueOf({ teams: 2 });
    const quick = await queueOf({ teams: 1, rooms: 2 });
    const { repoId, memberIds } = await createRepoWithTeam();
    await enqueueRepo(slow.challengeId, repoId, 9);
    await enqueueRepo(quick.challengeId, repoId, 9);
    const { myQueueStatus } = await import("../../src/modules/queue/reads.js");
    const byChallenge = new Map(
      (await myQueueStatus(memberIds[0]!)).map((row) => [row.challengeId, row.etaMinutes]),
    );
    expect(byChallenge.get(slow.challengeId)).toBe(20);
    expect(byChallenge.get(quick.challengeId)).toBe(0);
  });
});

describe("the pre-call notice", () => {
  async function pump() {
    const { pumpTick } = await import("../../src/modules/queue/pump.js");
    await pumpTick();
  }
  const warned = async (teams: Team[]) => {
    const marks: boolean[] = [];
    for (const team of teams) marks.push((await getEntry(team.entryId)).precalled_at !== null);
    return marks;
  };

  it.each([120, 5])("waits for the start time, %i minutes ahead", async (startsIn) => {
    await judgingWindow(startsIn, null);
    const { teams } = await queueOf({ teams: 3 });
    await pump();
    expect(await warned(teams)).toEqual([false, false, false]);
  });

  it("reaches each team when its own call is near, and only once", async () => {
    const { rooms, teams } = await queueOf({ teams: 4 });
    await put(teams[0]!, "presenting", rooms[0]!, 1);
    await pump();
    expect(await warned(teams.slice(1))).toEqual([true, false, false]);
    await put(teams[0]!, "presenting", rooms[0]!, 30);
    await pump();
    await pump();
    expect(await warned(teams.slice(1))).toEqual([true, true, false]);
    const { rows } = await pool.query(
      `SELECT payload->>'etaMinutes' AS minutes FROM notification_outbox
        WHERE channel = 'push' AND user_id = ANY($1::int[]) ORDER BY id`,
      [teams.map((team) => team.memberId)],
    );
    expect(rows.map((row) => Number(row.minutes))).toEqual([7, 10]);
  });

  it("never announces a call in zero minutes", async () => {
    const { teams } = await queueOf({ teams: 1 });
    await pump();
    const { rows } = await pool.query(
      `SELECT payload->>'etaMinutes' AS minutes FROM notification_outbox
        WHERE channel = 'push' AND user_id = $1`,
      [teams[0]!.memberId],
    );
    expect(rows).toEqual([{ minutes: "1" }]);
  });
});
