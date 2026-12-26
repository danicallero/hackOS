import "./env.js";
import { beforeEach, describe, expect, it } from "vitest";
import { countQueries, createUser, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  judgingStartsIn,
} from "./fixtures.js";

/** #966 */

useTestApp();

beforeEach(() => judgingStartsIn(-60));

describe("participantQueueStatusesMany", () => {
  it("matches the per-user read for users in mixed states", async () => {
    const { myQueueStatus, hasMyQueueItems, myQueueStatusMany, participantQueueStatusesMany } =
      await import("../../src/modules/queue/reads.js");
    const { pool } = await import("../../src/db/pool.js");
    const challengeA = await createChallenge({ title: "Batch A" });
    const challengeB = await createChallenge({ title: "Batch B" });
    const roomId = await createRoom({ name: "Batch room" });
    await assignChallengeToRoom(roomId, challengeA);

    const waitingTeam = await createRepoWithTeam();
    const secondWaiting = await createRepoWithTeam();
    const calledTeam = await createRepoWithTeam();
    const bothQueues = await createRepoWithTeam();
    const cancelledTeam = await createRepoWithTeam();
    const noEntries = await createUser();

    await enqueueRepo(challengeA, waitingTeam.repoId, 1);
    await enqueueRepo(challengeA, secondWaiting.repoId, 2);
    const calledEntry = await enqueueRepo(challengeA, calledTeam.repoId, 3);
    await pool.query(
      `UPDATE queue_entries SET status = 'called', position = NULL, called_at = now(),
              assigned_room_id = $2 WHERE id = $1`,
      [calledEntry, roomId],
    );
    await enqueueRepo(challengeA, bothQueues.repoId, 4);
    await enqueueRepo(challengeB, bothQueues.repoId, 1);
    const cancelled = await enqueueRepo(challengeA, cancelledTeam.repoId, 5);
    await pool.query(`UPDATE queue_entries SET status = 'cancelled' WHERE id = $1`, [cancelled]);

    const syntheticUser = await createUser();
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [syntheticUser]);

    const userIds = [
      waitingTeam.memberIds[0]!,
      secondWaiting.memberIds[0]!,
      calledTeam.memberIds[0]!,
      bothQueues.memberIds[0]!,
      cancelledTeam.memberIds[0]!,
      noEntries,
      syntheticUser,
    ];

    const participantView = (rows: Array<{ queueStep: number | null }> | undefined) =>
      rows?.map(({ queueStep: _workerOnly, ...row }) => row);
    const batch = await participantQueueStatusesMany(userIds);
    const raw = await myQueueStatusMany(userIds);
    expect([...batch.keys()]).toEqual(userIds);
    for (const userId of userIds) {
      const single = await myQueueStatus(userId);
      expect(participantView(raw.get(userId))).toEqual(single);
      const expected = (await hasMyQueueItems(userId)) ? single : [];
      expect(participantView(batch.get(userId))).toEqual(expected);
    }
    expect(batch.get(bothQueues.memberIds[0]!)).toHaveLength(2);
    expect(batch.get(calledTeam.memberIds[0]!)?.[0]?.status).toBe("called");
    expect(batch.get(secondWaiting.memberIds[0]!)?.[0]?.position).toBe(3);
    expect(batch.get(cancelledTeam.memberIds[0]!)).toEqual([]);
    expect(batch.get(noEntries)).toEqual([]);
    expect(await participantQueueStatusesMany([])).toEqual(new Map());
  });

  it("uses a constant number of queries for any number of users", async () => {
    const { participantQueueStatusesMany } = await import("../../src/modules/queue/reads.js");
    const challengeId = await createChallenge({ title: "Batch growth" });
    let position = 1;
    const run = async (size: number) => {
      const userIds: number[] = [];
      for (let i = 0; i < size; i++) {
        const team = await createRepoWithTeam();
        await enqueueRepo(challengeId, team.repoId, position++);
        userIds.push(team.memberIds[0]!);
      }
      let found = new Map<number, unknown[]>();
      const queries = await countQueries(async () => {
        found = await participantQueueStatusesMany(userIds);
      });
      expect([...found.values()].every((rows) => rows.length === 1)).toBe(true);
      return queries;
    };
    const small = await run(2);
    const large = await run(8);
    expect(large).toBe(small);
  });
});
