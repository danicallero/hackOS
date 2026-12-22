import type { Job } from "bullmq";
import { withTransaction } from "../../db/pool.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { putObject } from "../../lib/storage.js";
import { runAccountRemoval } from "../account-removal/removal.js";
import { buildExportBundle } from "./bundle.js";
import {
  claimForProcessing,
  getRequest,
  markCompleted,
  markFailed,
  markSyntheticRequest,
} from "./requests.service.js";

/** H54: exported as plain functions so tests run them without starting workers. */

const QUEUE_NAME = "data-subject-requests";

interface DataSubjectRequestJob {
  requestId: number;
}

export async function enqueueDataSubjectRequest(requestId: number): Promise<void> {
  await getQueue(QUEUE_NAME).add(
    QUEUE_NAME,
    { requestId },
    {
      jobId: `dsr-${requestId}`,
      attempts: 8,
      backoff: { type: "exponential", delay: 30_000 },
      removeOnComplete: true,
      // Failed jobs are kept for an operator to inspect; the database row is the durable retry
      // source even if the queue is unavailable.
      removeOnFail: { age: 24 * 60 * 60, count: 1_000 },
    },
  );
}

type ClaimedRequest = NonNullable<Awaited<ReturnType<typeof claimForProcessing>>>;

async function settleAccountlessRequest(requestId: number, claimed: ClaimedRequest) {
  if (claimed.type === "export") {
    await markFailed(requestId, "The account no longer exists");
  } else {
    await markCompleted(requestId);
  }
}

async function runExport(requestId: number, subjectUserId: number) {
  const key = `exports/${requestId}/user-${subjectUserId}-export.json`;
  // H54: removal takes the same user lock before changing state.
  await withTransaction(async (client) => {
    const bundle = await buildExportBundle(subjectUserId, client);
    await putObject(key, Buffer.from(JSON.stringify(bundle, null, 2)), "application/json");
  });
  await markCompleted(requestId, key);
}

async function runDeletion(requestId: number, claimed: ClaimedRequest, subjectUserId: number) {
  const result = await runAccountRemoval({
    targetId: subjectUserId,
    actorId: claimed.requested_by,
    source: "admin",
    // H54
    reason: claimed.reason ?? undefined,
  });
  if (result.status !== "completed") return;
  // A subject still inside the venue stays `processing` until a valid exit finalizes removal. The
  // check must include synthetic rows, or a completed fixture deletion would fail the job.
  const current = await getRequest(requestId, { includeSynthetic: true });
  if (current.status !== "completed") await markCompleted(requestId);
}

export async function processDataSubjectRequest(
  requestId: number,
  options: { throwOnFailure?: boolean } = {},
): Promise<void> {
  const claimed = await claimForProcessing(requestId);
  if (!claimed) return;

  try {
    if (claimed.subject_user_id == null) {
      await settleAccountlessRequest(requestId, claimed);
      return;
    }
    // The fixture boundary must be recorded before anything can scrub the subject relationship.
    await markSyntheticRequest(requestId, claimed.subject_user_id);
    if (claimed.type === "export") await runExport(requestId, claimed.subject_user_id);
    else await runDeletion(requestId, claimed, claimed.subject_user_id);
  } catch (err) {
    await markFailed(requestId, err instanceof Error ? err.message : String(err));
    // BullMQ rethrows so attempts and backoff apply; claimForProcessing accepts failed rows and
    // stale leases. Direct callers just get the failed row.
    if (options.throwOnFailure) throw err;
  }
}

registerWorker(QUEUE_NAME, async (job: Job<DataSubjectRequestJob>) => {
  await processDataSubjectRequest(job.data.requestId, { throwOnFailure: true });
});
