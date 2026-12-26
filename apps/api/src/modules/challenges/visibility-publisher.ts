import { config } from "../../config.js";
import { withTransaction } from "../../db/pool.js";
import { auditMany } from "../../lib/audit.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { publishDueWinners } from "../projects/winner-publication.js";
import { revealDueEnterprises } from "../sponsors/service.js";
import { revealDueChallenges } from "./service.js";

/**
 * H45: public routes read only the visible/hidden flag; this job flips it when the trigger matures.
 */

const QUEUE_NAME = "scheduled-visibility-publisher";

export async function runScheduledVisibilityPublisherOnce(): Promise<{
  challenges: number[];
  enterprises: number[];
}> {
  return withTransaction(async (client) => {
    const challenges = await revealDueChallenges(client);
    const enterprises = await revealDueEnterprises(client);

    await auditMany(client, [
      ...challenges.map((id) => ({
        actorId: null,
        source: "system",
        entityType: "challenge" as const,
        entityId: id,
        action: "scheduled_reveal" as const,
        after: { visibility: "visible" },
      })),
      ...enterprises.map((id) => ({
        actorId: null,
        source: "system",
        entityType: "enterprise" as const,
        entityId: id,
        action: "scheduled_reveal" as const,
        after: { visibility: "visible" },
      })),
    ]);

    return { challenges, enterprises };
  });
}

registerWorker(QUEUE_NAME, async () => {
  await runScheduledVisibilityPublisherOnce();
  await publishDueWinners();
});

export async function scheduleScheduledVisibilityPublisher(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE_NAME).add(
    QUEUE_NAME,
    {},
    { repeat: { every: 15_000 }, jobId: QUEUE_NAME, removeOnComplete: true, removeOnFail: true },
  );
}
