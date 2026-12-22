import { getQueue } from "../../lib/queues.js";

export const QUEUE_NAME = "logistics.wallet-sync";

export type SyncAction = "invalidate" | "refresh";

export interface SyncJobData {
  passIds: number[];
  action?: SyncAction;
}

export async function enqueueWalletSync(
  passIds: number[],
  action: SyncAction = "invalidate",
): Promise<void> {
  if (passIds.length === 0) return;
  const uniquePassIds = [...new Set(passIds)].sort((a, b) => a - b);
  await getQueue(QUEUE_NAME).add(
    `sync:${action}:${uniquePassIds.join(",")}`,
    {
      passIds: uniquePassIds,
      action,
    } satisfies SyncJobData,
    {
      attempts: 5,
      backoff: { type: "exponential", delay: 5_000 },
      removeOnComplete: true,
      removeOnFail: { age: 24 * 60 * 60, count: 1_000 },
    },
  );
}
