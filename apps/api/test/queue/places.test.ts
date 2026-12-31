import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  addChallengeJudge,
  assignChallengeToRoom,
  assignQueueGroupToRoom,
  broadcastCount,
  createChallenge,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  getEntry,
  judgingStartsIn,
  mergeChallengesIntoOneGroup,
} from "./fixtures.js";

/** H29, H38, H41: queues are prepared in private and teams see them when the judging starts. */

const getApp = useTestApp();
let app: App;
let operatorId: number;

beforeEach(async () => {
  app = await getApp();
  operatorId = await createUserWithCapabilities([
    CAPABILITIES.QUEUE_OPERATE,
    CAPABILITIES.QUEUE_ADMIN,
  ]);
});

async function sql(text: string, values: unknown[] = []) {
  const { pool } = await import("../../src/db/pool.js");
  return (await pool.query(text, values)).rows;
}

async function get(url: string, userId?: number) {
  const res = await app.inject({
    method: "GET",
    url,
    headers: userId === undefined ? {} : asUser(userId),
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
}

async function pump() {
  const { pumpTick } = await import("../../src/modules/queue/pump.js");
  await pumpTick();
}

type Team = { repoId: number; memberId: number; entryId: number };

/** A full door (`waitingArea: 0`) keeps the pump from calling anyone. */
async function queueOf(size: number, waitingArea = 0) {
  const challengeId = await createChallenge({ title: "Prepared challenge" });
  const roomId = await createRoom({ name: "Secret room", maxInWaitingArea: waitingArea });
  await assignChallengeToRoom(roomId, challengeId);
  const teams: Team[] = [];
  for (let position = 1; position <= size; position++) {
    const { repoId, memberIds } = await createRepoWithTeam(undefined, `Team ${position}`);
    teams.push({
      repoId,
      memberId: memberIds[0]!,
      entryId: await enqueueRepo(challengeId, repoId, position),
    });
  }
  return { challengeId, roomId, teams };
}

const mine = async (team: Team) => (await get("/api/queue/me", team.memberId))[0];

async function callByHand(roomId: number) {
  const res = await app.inject({
    method: "POST",
    url: `/api/queue/rooms/${roomId}/call-next`,
    headers: asUser(operatorId),
    payload: { force: true },
  });
  expect(res.statusCode, res.body).toBe(200);
}

const NOTHING = {
  status: "waiting",
  position: null,
  etaMinutes: null,
  queueTotal: null,
  calledAhead: null,
  room: null,
  rooms: [],
};

describe("what a team sees of its queue", () => {
  it("is only the challenge and the hour before the start", async () => {
    await judgingStartsIn(120);
    const { teams } = await queueOf(3);
    const entry = await mine(teams[1]!);
    expect(entry).toMatchObject({ ...NOTHING, challengeTitle: "Prepared challenge" });
    const [{ starts }] = await sql(`SELECT schedule_start_at AS starts FROM queue_settings`);
    expect(entry.hidden).toEqual({ startsAt: starts.toISOString() });
    expect(JSON.stringify(entry)).not.toContain("Secret room");
  });

  it.each([0, -60])("is everything once it starts (%i minutes)", async (minutes) => {
    await judgingStartsIn(minutes);
    const { teams } = await queueOf(3);
    expect(await mine(teams[1]!)).toMatchObject({ hidden: null, position: 2, queueTotal: 3 });
    expect((await mine(teams[1]!)).rooms).toHaveLength(1);
  });

  it("hides again when the start is moved later", async () => {
    await judgingStartsIn(-1);
    const { teams } = await queueOf(2);
    expect((await mine(teams[1]!)).position).toBe(2);
    await judgingStartsIn(30);
    expect(await mine(teams[1]!)).toMatchObject(NOTHING);
  });

  it("without a start, opens with the first call and closes when the queue is cleared", async () => {
    await judgingStartsIn(null);
    const { teams, roomId, challengeId } = await queueOf(3);
    expect(await mine(teams[2]!)).toMatchObject({ ...NOTHING, hidden: { startsAt: null } });
    await callByHand(roomId);
    expect(await mine(teams[2]!)).toMatchObject({ hidden: null, position: 3 });

    await sql(
      `INSERT INTO queue_history (queue_entry_id, action, previous_status, new_status)
       SELECT id, 'queue_clear', status, 'waiting' FROM queue_entries WHERE challenge_id = $1`,
      [challengeId],
    );
    await sql(
      `UPDATE queue_entries SET status = 'waiting', assigned_room_id = NULL, position = 1
        WHERE id = $1`,
      [teams[0]!.entryId],
    );
    expect(await mine(teams[2]!)).toMatchObject(NOTHING);
  });

  it("shows a team called early its call and its room, and nothing to the others", async () => {
    await judgingStartsIn(120);
    const { teams, roomId } = await queueOf(3);
    await callByHand(roomId);
    const called = await mine(teams[0]!);
    expect(called).toMatchObject({ status: "called", hidden: null, rooms: [] });
    expect(called.room.name).toBe("Secret room");
    const notices = await sql(`SELECT 1 FROM notification_outbox WHERE user_id = $1`, [
      teams[0]!.memberId,
    ]);
    expect(notices.length).toBeGreaterThan(0);
    expect(await mine(teams[1]!)).toMatchObject(NOTHING);
  });

  it("does not make review accounts wait", async () => {
    await judgingStartsIn(120);
    const { hidesPlace, readPlaces } = await import("../../src/modules/queue/places.js");
    const { pool } = await import("../../src/db/pool.js");
    const places = await readPlaces(pool);
    const entry = { status: "waiting", eventKey: places.event };
    expect(hidesPlace(places, { ...entry, synthetic: true })).toBeNull();
    expect(hidesPlace(places, { ...entry, synthetic: false })).not.toBeNull();
    expect(hidesPlace(places, { ...entry, eventKey: "2025", synthetic: false })).toBeNull();
  });
});

describe("what only organisers see before the start", () => {
  it("keeps the draw, the planned end and the rooms advice from the teams", async () => {
    await judgingStartsIn(120);
    const { teams } = await queueOf(2);
    const res = await app.inject({
      method: "GET",
      url: "/api/queue/draw",
      headers: asUser(teams[0]!.memberId),
    });
    expect(res.statusCode).toBe(403);
    expect((await get("/api/queue/groups", teams[0]!.memberId)).groups).toEqual([]);
    expect((await get("/api/queue/draw", operatorId)).plan.queues).toHaveLength(1);
  });
});

describe("the project page", () => {
  const read = (team: Team, userId: number) => get(`/api/me/projects/${team.repoId}`, userId);

  it("gives the team no place before the start and gives it after", async () => {
    await judgingStartsIn(120);
    const { teams, challengeId } = await queueOf(2);
    await sql(`INSERT INTO project_challenges (repo_id, challenge_id) VALUES ($1, $2)`, [
      teams[1]!.repoId,
      challengeId,
    ]);
    const before = await read(teams[1]!, teams[1]!.memberId);
    expect(before.presentations[0]).toMatchObject({ status: "waiting", position: null });
    expect(before.challenges.every((c: { position?: number }) => c.position == null)).toBe(true);
    await judgingStartsIn(-1);
    const after = await read(teams[1]!, teams[1]!.memberId);
    expect(after.presentations[0]).toMatchObject({ status: "waiting", position: 2 });
  });
});

describe("staff who also take part", () => {
  it("keep the whole queue on staff screens and wait like anyone on their own", async () => {
    await judgingStartsIn(120);
    const { teams, roomId, challengeId } = await queueOf(2);
    const both = await createUserWithCapabilities([
      CAPABILITIES.QUEUE_OPERATE,
      CAPABILITIES.JUDGE_PANEL,
    ]);
    await addChallengeJudge(challengeId, both);
    await sql(`INSERT INTO submissions (repo_id, user_id) VALUES ($1, $2)`, [
      teams[1]!.repoId,
      both,
    ]);
    const view = await get(`/api/queue/rooms/${roomId}/view`, both);
    expect(view.next.map((entry: { repo_id: number }) => entry.repo_id)).toEqual(
      teams.map((team) => team.repoId),
    );
    expect((await get("/api/queue/me", both))[0]).toMatchObject(NOTHING);
  });
});

describe("public TV", () => {
  it("says who sits in each room only where company and challenge are public", async () => {
    await judgingStartsIn(120);
    const { challengeId } = await queueOf(1);
    const host = async () => {
      const { invalidateSharedCache } = await import("../../src/lib/shared-cache.js");
      await invalidateSharedCache("tv");
      return (await get("/api/tv/rooms"))[0].host;
    };
    await sql(`UPDATE enterprises SET visibility = 'hidden'`);
    await sql(`UPDATE challenges SET visibility = 'hidden'`);
    expect(await host()).toEqual({ enterprise_name: null, challenges: [] });
    await sql(`UPDATE enterprises SET visibility = 'visible'`);
    await sql(`UPDATE challenges SET visibility = 'visible' WHERE id = $1`, [challengeId]);
    expect(await host()).toEqual({
      enterprise_name: expect.any(String),
      challenges: [expect.any(String)],
    });
  });

  it("names nobody before the start except a team that was called", async () => {
    await judgingStartsIn(120);
    const { roomId } = await queueOf(3);
    expect(await get("/api/tv/rooms")).toMatchObject([
      { idle: true, challenge: null, active: null, called: [], next: [] },
    ]);
    await callByHand(roomId);
    const { invalidateSharedCache } = await import("../../src/lib/shared-cache.js");
    await invalidateSharedCache("tv");
    const [view] = await get("/api/tv/rooms");
    expect(view.next).toEqual([]);
    expect(JSON.stringify(view)).toContain("Team 1");
    expect(JSON.stringify(view)).not.toContain("Team 2");
    await judgingStartsIn(-1);
    const { publishPlacesChanged } = await import("../../src/modules/queue/places-reveal.js");
    await publishPlacesChanged();
    expect((await get("/api/tv/rooms"))[0].next.length).toBeGreaterThan(0);
  });
});

describe("the first call of a room (H29)", () => {
  const called = async (url: string, user?: number) =>
    (await get(url, user)).map((view: { has_called: boolean }) => view.has_called);
  const views = "/api/queue/rooms/views";

  it("lists every room for operators before the start, and says which have called", async () => {
    await judgingStartsIn(120);
    const { roomId, challengeId } = await queueOf(2);
    await queueOf(1);
    expect(await called(views, operatorId)).toEqual([false, false]);
    expect((await get(views, operatorId))[0].next).toHaveLength(2);

    await callByHand(roomId);
    expect(await called(views, operatorId)).toEqual([true, false]);
    expect((await get("/api/tv/rooms")).map((view: { idle: boolean }) => view.idle)).toEqual([
      false,
      true,
    ]);

    await sql(`UPDATE queue_entries SET status = 'waiting', assigned_room_id = NULL`);
    expect(await called(views, operatorId), "its door is empty again").toEqual([true, false]);

    await sql(
      `INSERT INTO queue_history (queue_entry_id, previous_status, new_status, action)
       SELECT id, 'waiting', 'cancelled', 'queue_clear' FROM queue_entries WHERE challenge_id = $1`,
      [challengeId],
    );
    expect(await called(views, operatorId), "a rehearsal does not count").toEqual([false, false]);
  });
});

describe("the warning before a call", () => {
  it("waits for the places to be shown", async () => {
    await sql(`UPDATE queue_settings SET pre_call_notification_eta_minutes = 30`);
    await judgingStartsIn(null);
    const { teams } = await queueOf(2);
    await pump();
    expect((await getEntry(teams[0]!.entryId)).precalled_at).toBeNull();
    await judgingStartsIn(-1);
    await pump();
    expect((await getEntry(teams[0]!.entryId)).precalled_at).not.toBeNull();
  });
});

describe("the moment the places change", () => {
  async function reveals() {
    const { getQueue } = await import("../../src/lib/queues.js");
    const { QUEUE_PLACES_REVEAL } = await import("../../src/modules/queue/places-reveal.js");
    return getQueue(QUEUE_PLACES_REVEAL).getJobCountByTypes("waiting", "active", "delayed");
  }

  it("is told once when hidden, once per moved start and once at the start", async () => {
    await judgingStartsIn(120);
    await queueOf(2);
    const told: number[] = [];
    const start = await reveals();
    for (const minutes of [null, 60, null, -1, null]) {
      if (minutes !== null) await judgingStartsIn(minutes);
      await pump();
      told.push((await reveals()) - start);
    }
    expect(told).toEqual([1, 2, 2, 3, 3]);
  });

  it("reaches every waiting member and the public screens", async () => {
    const { teams } = await queueOf(2);
    const { publishPlacesChanged } = await import("../../src/modules/queue/places-reveal.js");
    const topics = teams.map((team) => `${SSE_TOPICS.USER_PREFIX}${team.memberId}`);
    topics.push(SSE_TOPICS.PUBLIC_TV);
    const before = await Promise.all(topics.map(broadcastCount));
    await publishPlacesChanged();
    const after = await Promise.all(topics.map(broadcastCount));
    expect(after.map((count, i) => count - before[i]!)).toEqual([1, 1, 1]);
  });

  it("does not tell a whole event in the same second", async () => {
    const sse = await import("../../src/lib/sse.js");
    const at: number[] = [];
    const spy = vi.spyOn(sse, "broadcast").mockImplementation(async (_topic, type) => {
      if (type === EVENTS.USER_QUEUE_CHANGED) at.push(performance.now());
      return undefined as never;
    });
    const { broadcastQueueChanged } = await import("../../src/modules/queue/notify.js");
    await broadcastQueueChanged(
      Array.from({ length: 120 }, (_, i) => i + 1),
      {},
    );
    spy.mockRestore();
    expect(at).toHaveLength(120);
    expect(at[119]! - at[0]!).toBeGreaterThan(400);
  });
});

describe("entry ids", () => {
  it("do not follow the drawn order", async () => {
    const challengeId = await createChallenge();
    const repos: number[] = [];
    for (let i = 0; i < 4; i++) repos.push((await createRepoWithTeam()).repoId);
    const { enqueueQueueRepos } = await import("../../src/modules/queue/enqueue.js");
    const { withTransaction } = await import("../../src/db/pool.js");
    const actorId = await createUser();
    const drawn = [...repos].reverse().map((repoId) => ({ challengeId, repoId }));
    await withTransaction((client) => enqueueQueueRepos(client, actorId, drawn));
    const rows = await sql(`SELECT repo_id, position FROM queue_entries ORDER BY id`);
    expect(rows.map((row) => row.repo_id)).toEqual(repos);
    expect(rows.map((row) => row.position)).toEqual([4, 3, 2, 1]);
  });
});

describe("a hidden challenge (H45)", () => {
  const SECRET = "Prepared challenge";
  const hide = () => sql(`UPDATE challenges SET visibility = 'hidden'`);
  const wall = async () => {
    const { invalidateSharedCache } = await import("../../src/lib/shared-cache.js");
    await invalidateSharedCache("tv");
    return (await get("/api/tv/rooms"))[0];
  };

  it("is not named on the public wall, nor its hidden company", async () => {
    await judgingStartsIn(-1);
    await queueOf(2);
    expect((await wall()).challenge.title).toBe(SECRET);
    await sql(`UPDATE enterprises SET visibility = 'hidden'`);
    expect((await wall()).challenge.enterprise_name).toBeNull();
    await hide();
    expect(await wall()).toMatchObject({ idle: false, challenge: null });
    expect(JSON.stringify(await wall())).not.toContain(SECRET);
  });

  it("is told to its team only once the team has to come", async () => {
    await judgingStartsIn(-1);
    const { roomId, teams } = await queueOf(2);
    await hide();
    const team = teams[0]!;
    await sql(
      `INSERT INTO project_challenges (repo_id, challenge_id)
       SELECT repo_id, challenge_id FROM queue_entries ON CONFLICT DO NOTHING`,
    );
    const { buildExportBundle } = await import("../../src/modules/exports/bundle.js");
    const seen = async () =>
      JSON.stringify([
        await get("/api/queue/me", team.memberId),
        await get("/api/me/projects", team.memberId),
        await get(`/api/me/projects/${team.repoId}`, team.memberId),
        await buildExportBundle(team.memberId),
      ]);
    expect(await seen()).not.toContain(SECRET);
    await callByHand(roomId);
    expect(await seen()).toContain(SECRET);
    expect((await mine(team)).challengeTitle).toBe(SECRET);
  });

  it("does not name a visible sibling's shared queue after itself", async () => {
    await judgingStartsIn(-1);
    const { challengeIds } = await createEnterpriseChallenges(2);
    const groupId = await mergeChallengesIntoOneGroup(challengeIds);
    await sql(`UPDATE queue_groups SET display_name = 'Open and Unrevealed' WHERE id = $1`, [
      groupId,
    ]);
    await sql(`UPDATE challenges SET title = 'Open' WHERE id = $1`, [challengeIds[0]]);
    await sql(`UPDATE challenges SET visibility = 'hidden' WHERE id = $1`, [challengeIds[1]]);
    const roomId = await createRoom({ maxInWaitingArea: 0 });
    await assignQueueGroupToRoom(roomId, groupId);
    const { repoId, memberIds } = await createRepoWithTeam();
    await enqueueRepo(challengeIds[0]!, repoId, 1);
    expect((await wall()).challenge.title).toBe("Open");
    expect((await get("/api/queue/me", memberIds[0]!))[0].challengeTitle).toBe("Open");
  });
});
