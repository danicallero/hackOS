import { getQueue, registerWorker } from "../../lib/queues.js";
import { backfill } from "./service.js";

/** H18: history backfill of a newly linked repository, retried until GitHub answers. */
export const GITHUB_BACKFILL_QUEUE = "github.backfill";

export async function processGithubBackfill(job: { data: { repoId: number } }): Promise<void> {
  try {
    await backfill(job.data.repoId);
  } catch (err) {
    console.error(`[github] backfill(${job.data.repoId}) failed`, err);
    throw err;
  }
}

registerWorker(GITHUB_BACKFILL_QUEUE, processGithubBackfill);

export async function enqueueBackfill(repoId: number): Promise<void> {
  await getQueue(GITHUB_BACKFILL_QUEUE).add(
    GITHUB_BACKFILL_QUEUE,
    { repoId },
    {
      attempts: 8,
      backoff: { type: "exponential", delay: 30_000 },
      removeOnComplete: true,
      removeOnFail: { age: 24 * 60 * 60, count: 1_000 },
    },
  );
}
