import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  assignQueueGroupToRoom,
  createChallenge,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  getEntry,
  mergeChallengesIntoOneGroup,
} from "./fixtures.js";

/** Each transition leaves only from the states the plan names (H29-H35, H37). */

const getApp = useTestApp();
let app: App;
let adminId: number;
let roomId: number;
let challengeId: number;

beforeEach(async () => {
  app = await getApp();
  await pool.query(
    `UPDATE queue_settings SET schedule_start_at = NULL, schedule_end_at = NULL WHERE id = 1`,
  );
  adminId = await createUserWithCapabilities([
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.QUEUE_OPERATE,
    CAPABILITIES.JUDGE_PANEL,
  ]);
  challengeId = await createChallenge();
  roomId = await createRoom();
  await assignChallengeToRoom(roomId, challengeId);
});

const post = (url: string, payload: Record<string, unknown> = {}) =>
  app.inject({ method: "POST", url, headers: asUser(adminId), payload });

async function entryIn(status: string): Promise<number> {
  const { repoId } = await createRepoWithTeam();
  const entryId = await enqueueRepo(challengeId, repoId, 1);
  const assigned = ["called", "in_room", "presenting"].includes(status);
  await pool.query(
    `UPDATE queue_entries
        SET status = $2, assigned_room_id = $3,
            called_at = CASE WHEN $4 THEN now() END,
            presentation_started_at = CASE WHEN $5 THEN now() END
      WHERE id = $1`,
    [entryId, status, assigned ? roomId : null, assigned, status === "presenting"],
  );
  return entryId;
}

describe("transitions refuse a team outside their origin states", () => {
  it.each([
    ["bring-in", "waiting", {}],
    ["complete", "in_room", {}],
    ["requeue", "waiting", { position: "bottom" }],
    ["re-enter", "waiting", { position: "top", reason: "forgotten" }],
    ["manual-call", "in_room", { targetStatus: "called" }],
  ])("%s from %s answers 409 and leaves the team", async (action, status, payload) => {
    const entryId = await entryIn(status);
    const body = action === "manual-call" ? { ...payload, roomId } : payload;
    const res = await post(`/api/queue/entries/${entryId}/${action}`, body);
    expect(res.statusCode).toBe(409);
    expect((await getEntry(entryId)).status).toBe(status);
  });

  it("refuses to pause a paused timer and to resume a running one", async () => {
    const entryId = await entryIn("presenting");
    expect((await post(`/api/queue/entries/${entryId}/resume-timer`)).statusCode).toBe(409);
    expect((await post(`/api/queue/entries/${entryId}/pause-timer`)).statusCode).toBe(200);
    expect((await post(`/api/queue/entries/${entryId}/pause-timer`)).statusCode).toBe(409);
  });
});

describe("transitions leave from every state the plan allows", () => {
  it("no-show from the room puts the team last and counts a call", async () => {
    const entryId = await entryIn("in_room");
    await pool.query(`UPDATE room_queue_state SET is_paused = true WHERE room_id = $1`, [roomId]);
    const res = await post(`/api/queue/entries/${entryId}/no-show`);
    expect(res.statusCode).toBe(200);
    const entry = await getEntry(entryId);
    expect(entry.status).toBe("waiting");
    expect(entry.call_count).toBe(1);
  });

  it("disqualifies a team that is presenting", async () => {
    const entryId = await entryIn("presenting");
    const res = await post(`/api/queue/entries/${entryId}/disqualify`, { reason: "rules" });
    expect(res.statusCode).toBe(200);
    expect((await getEntry(entryId)).status).toBe("disqualified");
  });
});

describe("who is called next (H29, H30)", () => {
  it("calls a higher-priority team before an earlier one", async () => {
    const first = await enqueueRepo(challengeId, (await createRepoWithTeam()).repoId, 1);
    const second = await enqueueRepo(challengeId, (await createRepoWithTeam()).repoId, 2);
    await pool.query(`UPDATE queue_entries SET priority = 5 WHERE id = $1`, [second]);
    await pool.query(`UPDATE room_queue_state SET max_in_waiting_area = 1 WHERE room_id = $1`, [
      roomId,
    ]);
    expect((await post(`/api/queue/rooms/${roomId}/call-next`)).statusCode).toBe(200);
    expect((await getEntry(second)).status).toBe("called");
    expect((await getEntry(first)).status).toBe("waiting");
  });

  it("never calls a project again for a challenge once its sibling entry was evaluated", async () => {
    const { challengeIds } = await createEnterpriseChallenges(2);
    const groupId = await mergeChallengesIntoOneGroup(challengeIds);
    await assignQueueGroupToRoom(roomId, groupId);
    const { repoId } = await createRepoWithTeam();
    const evaluated = await enqueueRepo(challengeIds[0] as number, repoId, 1);
    const sibling = await enqueueRepo(challengeIds[1] as number, repoId, 2);
    await pool.query(`UPDATE queue_entries SET status = 'completed' WHERE id = $1`, [evaluated]);

    await post(`/api/queue/rooms/${roomId}/call-next`);
    expect((await getEntry(sibling)).status).toBe("waiting");
  });
});
