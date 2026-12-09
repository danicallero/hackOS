import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  getEntry,
} from "./fixtures.js";

/** Bad input is refused where it enters (H29, H36, H39), and freed slots refill (H29). */

const getApp = useTestApp();
let app: App;
let adminId: number;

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
});

const send = (method: "POST" | "PATCH", url: string, payload: Record<string, unknown> = {}) =>
  app.inject({ method, url, headers: asUser(adminId), payload });

describe("boundary validation", () => {
  it("answers 404, not 500, to a judging session in an unknown room (H36)", async () => {
    const challengeId = await createChallenge();
    const { repoId } = await createRepoWithTeam();
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    const res = await send("POST", `/api/queue/entries/${entryId}/session`, { roomId: 987654 });
    expect(res.statusCode).toBe(404);
  });

  it("answers 404, not 500, to enqueuing an unknown project (H29)", async () => {
    const challengeId = await createChallenge();
    const res = await send("POST", `/api/queue/challenges/${challengeId}/enqueue`, {
      repoIds: [987654],
    });
    expect(res.statusCode).toBe(404);
  });

  it("refuses a judging window that ends before it starts, even across two saves (H39)", async () => {
    const start = "2027-02-20T10:00:00.000Z";
    const earlier = "2027-02-20T09:00:00.000Z";
    const both = await send("PATCH", "/api/queue/settings", {
      scheduleStartAt: start,
      scheduleEndAt: earlier,
    });
    expect(both.statusCode).toBe(400);

    expect(
      (await send("PATCH", "/api/queue/settings", { scheduleStartAt: start })).statusCode,
    ).toBe(200);
    const endOnly = await send("PATCH", "/api/queue/settings", { scheduleEndAt: earlier });
    expect(endOnly.statusCode).toBe(400);
    const { rows } = await pool.query(`SELECT schedule_end_at FROM queue_settings WHERE id = 1`);
    expect(rows[0].schedule_end_at).toBeNull();
  });
});

describe("a freed waiting-area slot refills at once (H29, H34)", () => {
  async function calledAndWaiting() {
    const challengeId = await createChallenge();
    const roomId = await createRoom({ maxInWaitingArea: 1 });
    await assignChallengeToRoom(roomId, challengeId);
    const first = await enqueueRepo(challengeId, (await createRepoWithTeam()).repoId, 1);
    const second = await enqueueRepo(challengeId, (await createRepoWithTeam()).repoId, 2);
    await send("POST", `/api/queue/rooms/${roomId}/call-next`);
    return { first, second };
  }

  it.each([
    ["skip", {}],
    ["cancel", {}],
    ["disqualify", { reason: "no show" }],
  ])("after %s", async (action, payload) => {
    const { first, second } = await calledAndWaiting();
    expect((await getEntry(first)).status).toBe("called");
    expect((await send("POST", `/api/queue/entries/${first}/${action}`, payload)).statusCode).toBe(
      200,
    );
    expect((await getEntry(second)).status).toBe("called");
  });
});
