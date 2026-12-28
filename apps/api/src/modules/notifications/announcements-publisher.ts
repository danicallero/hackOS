import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { config } from "../../config.js";
import { withTransaction } from "../../db/pool.js";
import { isScopedEditionClosed } from "../../lib/edition.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { broadcast } from "../../lib/sse.js";
import type { Announcement } from "./announcements-service.js";
import { fanOutAnnouncements } from "./announcements-service.js";

/**
 * H50, docs/product/rules.md §5.3: publish_at may be in the future at create time, so this job fans out rows that
 * just became visible. FOR UPDATE SKIP LOCKED prevents double sends across workers.
 */

const QUEUE_NAME = "announcements-publisher";

export async function runAnnouncementsPublisherOnce(): Promise<{ published: number }> {
  const published = await withTransaction(async (client) => {
    // Workers act on the current edition and ignore it once closed.
    if (await isScopedEditionClosed(client)) return { published: 0 };
    const { rows } = await client.query(
      `SELECT * FROM announcements
       WHERE event_key = current_edition()
         AND notify_users = TRUE
         AND fanned_out_at IS NULL
         AND (publish_at IS NULL OR publish_at <= now())
         AND (expires_at IS NULL OR expires_at > now())
       ORDER BY id
       FOR UPDATE SKIP LOCKED`,
    );

    await fanOutAnnouncements(client, rows as Announcement[]);
    return { published: rows.length };
  });
  if (published.published > 0) {
    await broadcast(SSE_TOPICS.CONTENT, EVENTS.CONTENT_ANNOUNCEMENT, {
      action: "scheduled_publish",
    });
  }
  return published;
}

registerWorker(QUEUE_NAME, async () => {
  await runAnnouncementsPublisherOnce();
});

export async function scheduleAnnouncementsPublisher(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE_NAME).add(
    QUEUE_NAME,
    {},
    { repeat: { every: 15_000 }, jobId: QUEUE_NAME, removeOnComplete: true, removeOnFail: true },
  );
}
