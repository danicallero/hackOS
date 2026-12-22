import type { Job } from "bullmq";

import { pool } from "../../db/pool.js";
import { registerWorker } from "../../lib/queues.js";
import { NotFoundError } from "../../runtime/errors.js";

import { collectWalletArtifactsByPassIds, invalidateWalletProviders } from "./artifacts.js";

import { runAccountRemoval } from "./orchestrator.js";

import { REMOVAL_RETRY_QUEUE } from "./preparation.js";

import type { RemovalRetryJob } from "./types.js";

export async function processAccountRemovalRetry(job: Job<RemovalRetryJob>): Promise<void> {
  // Pass row ids, not raw credentials: a canceled request can still invalidate the old copy
  // without touching a reissued pass.
  const walletArtifacts = await collectWalletArtifactsByPassIds(pool, job.data.walletPassIds ?? []);
  await invalidateWalletProviders(walletArtifacts);
  try {
    await runAccountRemoval({
      ...job.data,
      scheduleRetry: false,
      skipWalletProviderInvalidation: true,
    });
  } catch (error) {
    // Another finalizer completed the removal first.
    if (error instanceof NotFoundError) return;
    throw error;
  }
}

registerWorker(REMOVAL_RETRY_QUEUE, processAccountRemovalRetry);
