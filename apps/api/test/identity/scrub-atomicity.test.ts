import "./env.js";
import { describe, expect, it, vi } from "vitest";
import { createUser, useTestApp } from "../helpers.js";

const failure = vi.hoisted(() => ({ armed: false }));

vi.mock("../../src/modules/queue/broadcast.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/modules/queue/broadcast.js")>();
  return {
    ...actual,
    queueEntryFixtureMarkers: (...args: Parameters<typeof actual.queueEntryFixtureMarkers>) => {
      if (failure.armed) return Promise.reject(new Error("marker lookup failed"));
      return actual.queueEntryFixtureMarkers(...args);
    },
  };
});

const getApp = useTestApp();

describe("account scrub is all-or-nothing (H54)", () => {
  it("a marker lookup failure rolls the whole scrub back and a retry completes it", async () => {
    await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const { createChallenge, createRepoWithTeam, enqueueRepo } = await import(
      "../queue/fixtures.js"
    );
    const { runAccountRemoval } = await import("../../src/modules/account-removal/orchestrator.js");
    const user = await createUser({ email: "atomic-scrub@example.test" });
    const challengeId = await createChallenge();
    const { repoId } = await createRepoWithTeam([user]);
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    const options = {
      targetId: user,
      actorId: null,
      source: "system",
      requestedAction: "delete" as const,
      scheduleRetry: false,
    };

    failure.armed = true;
    try {
      await expect(runAccountRemoval(options)).rejects.toThrow("marker lookup failed");
    } finally {
      failure.armed = false;
    }

    expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [user])).rowCount).toBe(1);
    expect((await pool.query(`SELECT 1 FROM repos WHERE id = $1`, [repoId])).rowCount).toBe(1);
    expect(
      (await pool.query(`SELECT 1 FROM queue_entries WHERE id = $1`, [entryId])).rowCount,
    ).toBe(1);
    const { rows } = await pool.query(`SELECT account_state FROM users WHERE id = $1`, [user]);
    expect(rows[0].account_state).toBe("removal_pending");

    const retried = await runAccountRemoval(options);
    expect(retried).toEqual({ status: "completed", deleted: true });
    expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [user])).rowCount).toBe(0);
    expect((await pool.query(`SELECT 1 FROM repos WHERE id = $1`, [repoId])).rowCount).toBe(0);
  });
});
