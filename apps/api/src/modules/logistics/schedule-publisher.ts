import { config } from "../../config.js";
import { withTransaction } from "../../db/pool.js";
import { auditMany } from "../../lib/audit.js";
import { isScopedEditionClosed } from "../../lib/edition.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { emitScheduleChanged, revealDueScheduleItems } from "./schedule.js";

/**
 * H47, H48, H53, issue #80: publish_at alone changes nothing; this flips visibility so open
 * clients update and the reveal is audited.
 */

const QUEUE_NAME = "schedule-visibility-publisher";

export async function runScheduleVisibilityPublisherOnce(): Promise<{ published: number[] }> {
  const published = await withTransaction(async (client) => {
    // A closed edition is read-only (docs/features/editions.md §3).
    if (await isScopedEditionClosed(client)) return [];
    const ids = await revealDueScheduleItems(client);
    await auditMany(
      client,
      ids.map((id) => ({
        actorId: null,
        source: "system",
        entityType: "schedule",
        entityId: id,
        action: "scheduled_reveal",
        after: { visibility: "shown" },
      })),
    );
    return ids;
  });
  if (published.length > 0) {
    await emitScheduleChanged({ action: "scheduled_reveal", ids: published });
  }
  return { published };
}

registerWorker(QUEUE_NAME, async () => {
  await runScheduleVisibilityPublisherOnce();
});

export async function scheduleSchedulePublisher(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE_NAME).add(
    QUEUE_NAME,
    {},
    { repeat: { every: 15_000 }, jobId: QUEUE_NAME, removeOnComplete: true, removeOnFail: true },
  );
}
