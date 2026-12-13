import "./env.js";
import pg from "pg";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { truncateAll } from "../helpers.js";
import {
  assignQueueGroupToRoom,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  getEntry,
  queueGroupOf,
} from "./fixtures.js";

/**
 * Query-count growth for queue operations that used to loop per challenge or
 * per queue group (H29, H38, H46): the count must be the same for a small and
 * a large input.
 */

beforeEach(async () => {
  await truncateAll();
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
  const { pool } = await import("../../src/db/pool.js");
  await pool.query(
    `UPDATE queue_settings
        SET schedule_start_at = NULL, schedule_end_at = NULL,
            pre_call_notification_eta_minutes = 10
      WHERE id = 1`,
  );
});

afterAll(async () => {
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  const { pool } = await import("../../src/db/pool.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function countQueries(work: () => Promise<unknown>): Promise<number> {
  const spy = vi.spyOn(pg.Client.prototype, "query");
  try {
    await work();
    return spy.mock.calls.length;
  } finally {
    spy.mockRestore();
  }
}

describe("queue N+1 guards", () => {
  it("splits a shared queue in a constant number of queries", async () => {
    const { splitQueueGroup, mergeQueueGroups } = await import(
      "../../src/modules/queue/group-merge.js"
    );
    const { pool } = await import("../../src/db/pool.js");
    const { createUser } = await import("../helpers.js");
    const actorId = await createUser();

    const run = async (size: number) => {
      const { enterpriseId, challengeIds } = await createEnterpriseChallenges(size);
      for (const [i, challengeId] of challengeIds.entries()) {
        for (let n = 0; n < 2; n++) {
          const { repoId } = await createRepoWithTeam();
          await enqueueRepo(challengeId, repoId, n + 1 + i * 2);
        }
      }
      const merged = await mergeQueueGroups({
        enterpriseId,
        challengeIds,
        displayName: "Shared",
        actorId,
      });
      let groups: Awaited<ReturnType<typeof splitQueueGroup>> = [];
      const queries = await countQueries(async () => {
        groups = await splitQueueGroup({ enterpriseId, queueGroupId: merged.id, actorId });
      });
      expect(groups).toHaveLength(size);
      const distinct = new Set(await Promise.all(challengeIds.map(queueGroupOf)));
      expect(distinct.size).toBe(size);
      const { rows } = await pool.query(
        `SELECT challenge_id, array_agg(position ORDER BY position) AS positions
           FROM queue_entries WHERE challenge_id = ANY($1::int[]) GROUP BY challenge_id`,
        [challengeIds],
      );
      for (const row of rows) expect(row.positions).toEqual([1, 2]);
      return queries;
    };

    const small = await run(2);
    const large = await run(6);
    expect(large).toBe(small);
  });

  it("recreates default queue groups in a constant number of queries", async () => {
    const { resetJudgingData } = await import("../../src/modules/queue/reset.js");
    const { pool } = await import("../../src/db/pool.js");
    const { createUser } = await import("../helpers.js");
    const actorId = await createUser();

    const run = async (size: number) => {
      await truncateAll();
      const { challengeIds } = await createEnterpriseChallenges(size);
      let recreated = 0;
      const queries = await countQueries(async () => {
        recreated = (await resetJudgingData(actorId)).counts.queueGroupsRecreated;
      });
      expect(recreated).toBe(size);
      const { rows } = await pool.query(
        `SELECT count(DISTINCT queue_group_id)::int AS groups, count(*)::int AS links
           FROM queue_group_challenges WHERE challenge_id = ANY($1::int[])`,
        [challengeIds],
      );
      expect(rows[0]).toEqual({ groups: size, links: size });
      return queries;
    };

    const small = await run(2);
    const large = await run(6);
    expect(large).toBe(small);
  });

  it("signals participants for many entries with one group lookup", async () => {
    const { broadcastEntries } = await import("../../src/modules/queue/internal.js");
    const { pool } = await import("../../src/db/pool.js");

    const run = async (size: number) => {
      await truncateAll();
      const { challengeIds } = await createEnterpriseChallenges(size);
      for (const challengeId of challengeIds) {
        const { repoId } = await createRepoWithTeam();
        await enqueueRepo(challengeId, repoId, 1);
      }
      const { rows } = await pool.query(`SELECT * FROM queue_entries ORDER BY id`);
      return countQueries(() => broadcastEntries(rows, false));
    };

    const small = await run(2);
    const large = await run(6);
    expect(large).toBe(small);
  });

  it("ranks every queue group for pre-calls in a constant number of queries", async () => {
    const { pumpTick } = await import("../../src/modules/queue/pump.js");
    const { pool } = await import("../../src/db/pool.js");

    const setup = async (groups: number) => {
      await truncateAll();
      const entryIds: number[] = [];
      for (let g = 0; g < groups; g++) {
        const { challengeIds } = await createEnterpriseChallenges(1);
        const roomId = await createRoom({ maxInWaitingArea: 0 });
        await assignQueueGroupToRoom(roomId, await queueGroupOf(challengeIds[0]!));
        const { repoId } = await createRepoWithTeam();
        entryIds.push(await enqueueRepo(challengeIds[0]!, repoId, 1));
      }
      return entryIds;
    };

    // Nobody is inside the threshold, so no group pays for a claim.
    const idle = async (groups: number) => {
      const entryIds = await setup(groups);
      await pool.query(`UPDATE queue_settings SET pre_call_notification_eta_minutes = 0`);
      const queries = await countQueries(() => pumpTick());
      for (const id of entryIds) expect((await getEntry(id)).precalled_at).toBeNull();
      return queries;
    };
    expect(await idle(4)).toBe(await idle(1));

    const entryIds = await setup(3);
    await pool.query(`UPDATE queue_settings SET pre_call_notification_eta_minutes = 10`);
    await pumpTick();
    for (const id of entryIds) expect((await getEntry(id)).precalled_at).not.toBeNull();
  });
});
