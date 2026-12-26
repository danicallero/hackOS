import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  mergeChallengesIntoOneGroup,
  queueGroupOf,
} from "./fixtures.js";

/** H40, H46: the list of queues and the judging desk show the same figures. */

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

async function send(method: "GET" | "POST" | "DELETE", url: string, payload?: object) {
  const res = await app.inject({ method, url, headers: asUser(adminId), payload });
  expect(res.statusCode, `${url}: ${res.body}`).toBeLessThan(300);
  return res.json();
}

const act = (entryId: number, action: string) =>
  send("POST", `/api/queue/entries/${entryId}/${action}`, { reason: "Test" });

async function listed(groupId: number) {
  const { groups } = await send("GET", "/api/queue/groups");
  const { evaluatedTeams, totalTeams } = groups.find((g: { id: number }) => g.id === groupId);
  return { evaluated: evaluatedTeams, total: totalTeams };
}

/** Added up as the desk does (judging-live-bar.tsx). */
async function onDesk(challengeId: number) {
  const p = await send("GET", `/api/queue/challenges/${challengeId}/progress`);
  const remaining = p.waiting + p.called + p.inProgress;
  return {
    evaluated: p.evaluated,
    total: remaining + p.evaluated + p.disqualified + p.other,
    remaining,
  };
}

async function setStatus(entryId: number, status: string, roomId: number | null = null) {
  const { pool } = await import("../../src/db/pool.js");
  await pool.query(
    `UPDATE queue_entries SET status = $2, assigned_room_id = $3,
            called_at = now(), room_entered_at = now(), presentation_started_at = now()
      WHERE id = $1`,
    [entryId, status, roomId],
  );
}

async function enqueue(challengeId: number, position: number) {
  const { repoId } = await createRepoWithTeam();
  return { repoId, entryId: await enqueueRepo(challengeId, repoId, position) };
}

describe("queue progress (H40, H46)", () => {
  it("follows a presentation, a no-show, a withdrawal and a disqualification", async () => {
    const challengeId = await createChallenge();
    const groupId = await queueGroupOf(challengeId);
    const roomId = await createRoom();
    await assignChallengeToRoom(roomId, challengeId);
    const entries: number[] = [];
    for (let i = 1; i <= 5; i++) entries.push((await enqueue(challengeId, i)).entryId);
    const expectBoth = async (evaluated: number, total: number, remaining: number) => {
      expect(await listed(groupId)).toEqual({ evaluated, total });
      expect(await onDesk(challengeId)).toEqual({ evaluated, total, remaining });
    };

    await expectBoth(0, 5, 5);
    await setStatus(entries[0]!, "presenting", roomId);
    await expectBoth(0, 5, 5);
    await act(entries[0]!, "complete");
    await expectBoth(1, 5, 4);
    await setStatus(entries[1]!, "called", roomId);
    await act(entries[1]!, "no-show");
    await expectBoth(1, 5, 4);
    await act(entries[2]!, "cancel");
    await expectBoth(1, 5, 3);
    await act(entries[3]!, "disqualify");
    await expectBoth(1, 5, 2);
  });

  it("counts a team in two challenges of a shared queue once, whichever the desk asks for", async () => {
    const { challengeIds } = await createEnterpriseChallenges(2);
    const [first, second] = challengeIds as [number, number];
    const groupId = await mergeChallengesIntoOneGroup(challengeIds);
    const both = await enqueue(first, 1);
    await enqueueRepo(second, both.repoId, 2);
    await enqueue(first, 3);
    await enqueue(second, 4);
    await setStatus(both.entryId, "completed");

    expect(await listed(groupId)).toEqual({ evaluated: 1, total: 3 });
    for (const challengeId of challengeIds)
      expect(await onDesk(challengeId)).toEqual({ evaluated: 1, total: 3, remaining: 2 });
  });

  it("is 0 of 0 for a queue with no teams, never filled or cleared", async () => {
    const challengeId = await createChallenge();
    const groupId = await queueGroupOf(challengeId);
    expect(await listed(groupId)).toEqual({ evaluated: 0, total: 0 });

    await enqueue(challengeId, 1);
    expect(await listed(groupId)).toEqual({ evaluated: 0, total: 1 });
    await send("DELETE", `/api/queue/groups/${groupId}/entries`);
    expect(await listed(groupId)).toEqual({ evaluated: 0, total: 0 });
    expect(await onDesk(challengeId)).toEqual({ evaluated: 0, total: 0, remaining: 0 });
  });
});
