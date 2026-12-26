import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  assignQueueGroupToRoom,
  createChallenge,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  judgingStartsIn,
  mergeChallengesIntoOneGroup,
  queueGroupOf,
} from "./fixtures.js";

/** H29, H30, H38, H41, H46: one position everywhere, 1 = the next team to enter. */

const getApp = useTestApp();
let app: App;
let adminId: number;

beforeEach(async () => {
  app = await getApp();
  await judgingStartsIn(-60);
  adminId = await createUserWithCapabilities([
    CAPABILITIES.QUEUE_OPERATE,
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.JUDGE_PANEL,
  ]);
});

type Team = { repoId: number; memberId: number; entryId: number };

/** `waitingArea: 0` keeps the automatic top-up from calling anyone mid-test. */
async function queueOf(size: number, waitingArea = 0) {
  const challengeId = await createChallenge();
  const roomId = await createRoom({ maxInWaitingArea: waitingArea });
  await assignChallengeToRoom(roomId, challengeId);
  const teams: Team[] = [];
  for (let i = 1; i <= size; i++) teams.push(await enqueueTeam(challengeId, i));
  return { challengeId, roomId, teams, groupId: await queueGroupOf(challengeId) };
}

async function enqueueTeam(challengeId: number, position: number): Promise<Team> {
  const { repoId, memberIds } = await createRepoWithTeam();
  return {
    repoId,
    memberId: memberIds[0]!,
    entryId: await enqueueRepo(challengeId, repoId, position),
  };
}

async function post(url: string, payload: Record<string, unknown> = {}) {
  return app.inject({ method: "POST", url, headers: asUser(adminId), payload });
}

const callNext = (roomId: number) => post(`/api/queue/rooms/${roomId}/call-next`, { force: true });
const bringIn = (team: Team) => post(`/api/queue/entries/${team.entryId}/bring-in`);
const moveTo = (team: Team, position: number) =>
  post(`/api/queue/entries/${team.entryId}/move-to`, { position });

async function mine(team: Team) {
  const { myQueueStatus } = await import("../../src/modules/queue/reads.js");
  return (await myQueueStatus(team.memberId))[0] ?? null;
}

const positions = async (teams: Team[]) => {
  const shown: Array<number | null> = [];
  for (const team of teams) shown.push((await mine(team))?.position ?? null);
  return shown;
};

describe("queue position", () => {
  it("counts the teams at the door, and does not move anyone when they are called", async () => {
    const { roomId, teams } = await queueOf(4);
    expect(await positions(teams)).toEqual([1, 2, 3, 4]);

    await callNext(roomId);
    await callNext(roomId);
    expect((await mine(teams[1]!))?.status).toBe("called");
    expect(await positions(teams)).toEqual([1, 2, 3, 4]);
  });

  it("moves everyone up once the first team enters, and never counts the team inside", async () => {
    const { roomId, teams } = await queueOf(4);
    await callNext(roomId);
    await callNext(roomId);

    expect((await bringIn(teams[0]!)).statusCode).toBe(200);
    expect(await positions(teams)).toEqual([null, 1, 2, 3]);

    expect((await post(`/api/queue/entries/${teams[0]!.entryId}/start`)).statusCode).toBe(200);
    expect(await positions(teams)).toEqual([null, 1, 2, 3]);
  });

  it("estimates the time until the call, which the teams at the door do not delay", async () => {
    const { roomId, teams } = await queueOf(3);
    const before = (await mine(teams[1]!))?.etaMinutes;
    await callNext(roomId);
    const after = await mine(teams[1]!);
    expect(after?.position).toBe(2);
    expect(before).toBe(10);
    expect(after?.etaMinutes).toBe(before);
    expect(await mine(teams[0]!)).toMatchObject({ status: "called", etaMinutes: null });
  });

  it("numbers a queue served by several rooms once, without repeats", async () => {
    const { roomId, challengeId, teams } = await queueOf(4);
    const otherRoom = await createRoom({ maxInWaitingArea: 0 });
    await assignChallengeToRoom(otherRoom, challengeId);
    await callNext(roomId);
    await callNext(otherRoom);

    expect(await positions(teams)).toEqual([1, 2, 3, 4]);
    const { roomView } = await import("../../src/modules/queue/reads.js");
    const view = await roomView(otherRoom);
    expect(view.called.map((entry) => entry.position)).toEqual([2]);
    expect(view.next.map((entry) => entry.position)).toEqual([3, 4]);
  });

  it("shows staff and participants the same number on every surface", async () => {
    const { roomId, teams, groupId, challengeId } = await queueOf(3);
    await callNext(roomId);
    const expected = [1, 2, 3];
    const { roomView, queueGroupQueue, repoChallenges } = await import(
      "../../src/modules/queue/reads.js"
    );
    const { exportQueueCsv } = await import("../../src/modules/queue/exports.js");

    expect(await positions(teams)).toEqual(expected);
    const view = await roomView(roomId);
    expect([...view.called, ...view.next].map((entry) => entry.position)).toEqual(expected);
    expect((await queueGroupQueue(groupId)).entries.map((entry) => entry.position)).toEqual(
      expected,
    );
    for (const [index, team] of teams.entries()) {
      expect((await repoChallenges(team.repoId))[0]?.position).toBe(expected[index]);
      const search = await app.inject({
        method: "GET",
        url: `/api/queue/challenges/${challengeId}/search?q=${team.repoId}`,
        headers: asUser(adminId),
      });
      expect(search.statusCode).toBe(200);
      const found = (search.json() as Array<{ id: number; position: number }>).find(
        (entry) => entry.id === team.entryId,
      );
      expect(found?.position).toBe(expected[index]);
    }
    const [header, ...lines] = (await exportQueueCsv(challengeId, false)).trim().split(/\r?\n/);
    const column = header!.split(",").indexOf("position");
    expect(lines.map((line) => Number(line.split(",")[column]))).toEqual(expected);
  });
});

describe("move to position", () => {
  it("lands every waiting team at the number asked for", async () => {
    const { roomId, teams } = await queueOf(5);
    await callNext(roomId);
    await callNext(roomId);
    for (const target of [3, 4, 5]) {
      expect((await moveTo(teams[4]!, target)).statusCode).toBe(200);
      expect((await mine(teams[4]!))?.position).toBe(target);
    }
  });

  it("goes no further than the first place behind the door, or the last one", async () => {
    const { roomId, teams } = await queueOf(5);
    await callNext(roomId);
    await callNext(roomId);
    await moveTo(teams[4]!, 1);
    expect((await mine(teams[4]!))?.position).toBe(3);
    await moveTo(teams[4]!, 99);
    expect((await mine(teams[4]!))?.position).toBe(5);
  });

  it("frees the place of a called team that goes back to the queue", async () => {
    const { roomId, teams } = await queueOf(4);
    await callNext(roomId);
    await callNext(roomId);
    await moveTo(teams[0]!, 3);
    expect(await mine(teams[0]!)).toMatchObject({ status: "waiting", position: 3 });
    expect(await positions(teams)).toEqual([3, 1, 2, 4]);
  });
});

describe("call order follows the number shown (H29, H34, H35)", () => {
  const noShow = (team: Team) => post(`/api/queue/entries/${team.entryId}/no-show`);
  const called = async (roomId: number) => (await callNext(roomId)).json().entry.id;

  it("calls a team with a no-show after the others, and before a team added later", async () => {
    const { roomId, challengeId, teams } = await queueOf(2);
    await callNext(roomId);
    expect((await noShow(teams[0]!)).statusCode).toBe(200);
    const late = await enqueueTeam(challengeId, 3);
    expect(await positions([...teams, late])).toEqual([2, 1, 3]);

    expect(await called(roomId)).toBe(teams[1]!.entryId);
    expect(await called(roomId)).toBe(teams[0]!.entryId);
    expect(await called(roomId)).toBe(late.entryId);
  });

  it("calls first a team that staff moved to number 1 after a no-show", async () => {
    const { roomId, teams } = await queueOf(3);
    await callNext(roomId);
    await noShow(teams[0]!);
    await moveTo(teams[0]!, 1);
    expect(await positions(teams)).toEqual([1, 2, 3]);

    expect(await called(roomId)).toBe(teams[0]!.entryId);
  });

  it("calls first a team with a no-show that a pause returned to the top", async () => {
    const { roomId, teams } = await queueOf(3);
    await callNext(roomId);
    await noShow(teams[0]!);
    await moveTo(teams[0]!, 1);
    await post(`/api/queue/entries/${teams[0]!.entryId}/manual-call`, {
      targetStatus: "called",
      roomId,
    });
    expect(await mine(teams[0]!)).toMatchObject({ status: "called" });
    await post(`/api/queue/rooms/${roomId}/pause`);
    expect(await mine(teams[0]!)).toMatchObject({ status: "waiting", position: 1 });

    await post(`/api/queue/rooms/${roomId}/resume`);
    expect(await called(roomId)).toBe(teams[0]!.entryId);
  });
});

describe("shared queue of several challenges (H46)", () => {
  it("sends a team back from the room last at the door, and a pause returns the door in its order", async () => {
    const { roomId, teams } = await queueOf(4);
    for (let i = 0; i < 3; i++) await callNext(roomId);
    await bringIn(teams[0]!);
    const sentBack = await post(`/api/queue/entries/${teams[0]!.entryId}/send-back`);
    expect(sentBack.statusCode).toBe(200);
    expect(await positions(teams)).toEqual([3, 1, 2, 4]);

    const paused = await post(`/api/queue/rooms/${roomId}/pause`);
    expect(paused.statusCode).toBeLessThan(300);
    const states = await Promise.all(teams.map(async (team) => (await mine(team))?.status));
    expect(states).toEqual(["waiting", "waiting", "waiting", "waiting"]);
    expect(await positions(teams)).toEqual([3, 1, 2, 4]);
  });

  it("gives a team one place, and moves all its entries with it", async () => {
    const { challengeIds } = await createEnterpriseChallenges(2);
    const groupId = await mergeChallengesIntoOneGroup(challengeIds);
    const roomId = await createRoom({ maxInWaitingArea: 0 });
    await assignQueueGroupToRoom(roomId, groupId);
    const both = await enqueueTeam(challengeIds[0]!, 1);
    await enqueueRepo(challengeIds[1]!, both.repoId, 2);
    const second = await enqueueTeam(challengeIds[0]!, 3);
    const third = await enqueueTeam(challengeIds[1]!, 4);
    expect(await positions([both, second, third])).toEqual([1, 2, 3]);

    await moveTo(both, 3);
    expect(await positions([both, second, third])).toEqual([3, 1, 2]);

    await callNext(roomId);
    expect(await positions([both, second, third])).toEqual([3, 1, 2]);
  });
});

describe("concurrency", () => {
  it("keeps the numbers dense and unique under parallel calls, entries and moves", async () => {
    const { roomId, challengeId, teams, groupId } = await queueOf(6);
    const otherRoom = await createRoom({ maxInWaitingArea: 0 });
    await assignChallengeToRoom(otherRoom, challengeId);
    await callNext(roomId);

    const results = await Promise.all([
      callNext(roomId),
      callNext(otherRoom),
      bringIn(teams[0]!),
      moveTo(teams[5]!, 3),
      moveTo(teams[4]!, 99),
    ]);
    for (const result of results) expect(result.statusCode).toBeLessThan(500);
    expect(results[2]!.statusCode).toBe(200);

    const { queueGroupQueue } = await import("../../src/modules/queue/reads.js");
    const { entries } = await queueGroupQueue(groupId);
    const numbered = entries.flatMap((entry) => (entry.position == null ? [] : [entry]));
    expect(numbered.map((entry) => entry.position).sort((a, b) => a! - b!)).toEqual([
      1, 2, 3, 4, 5,
    ]);

    // A parallel call skips the rows a move holds, so call again once everything has settled.
    await callNext(roomId);
    const after = (await queueGroupQueue(groupId)).entries;
    const called = after.filter((entry) => entry.status === "called");
    expect(called.length).toBeGreaterThan(0);
    expect(called.map((entry) => entry.position)).toEqual(called.map((_, index) => index + 1));
  });
});
