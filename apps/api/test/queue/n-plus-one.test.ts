import "./env.js";
import { beforeEach, describe, expect, it } from "vitest";
import { countQueries, truncateAll, useTestApp } from "../helpers.js";
import {
  assignQueueGroupToRoom,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  getEntry,
  queueGroupOf,
} from "./fixtures.js";

/** H29, H38, H46: query counts must not grow with the number of challenges or groups. */

useTestApp();

beforeEach(async () => {
  const { pool } = await import("../../src/db/pool.js");
  await pool.query(
    `UPDATE queue_settings
        SET schedule_start_at = now() - interval '1 hour', schedule_end_at = NULL,
            pre_call_notification_eta_minutes = 10
      WHERE id = 1`,
  );
});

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
        // A team at the door keeps the next call ten minutes away.
        const atDoor = await createRepoWithTeam();
        const calledId = await enqueueRepo(challengeIds[0]!, atDoor.repoId, 1);
        await pool.query(
          `UPDATE queue_entries SET status = 'called', called_at = now(), assigned_room_id = $2
            WHERE id = $1`,
          [calledId, roomId],
        );
        // H38: without a start, the first call is what shows the places and lets warnings out.
        await pool.query(
          `INSERT INTO queue_history (queue_entry_id, action, previous_status, new_status)
           VALUES ($1, 'call_next', 'waiting', 'called')`,
          [calledId],
        );
        const { repoId } = await createRepoWithTeam();
        entryIds.push(await enqueueRepo(challengeIds[0]!, repoId, 2));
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
