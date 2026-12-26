import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { getQueue, registerWorker } from "../../lib/queues.js";

const QUEUE_NAME = "audit-origin-purger";
const BATCH_SIZE = 1000;

/** H53: how long an entry keeps the IP and the device it came from. The rest of it stays. */
export const AUDIT_ORIGIN_DAYS = 90;

/** Each batch is its own transaction, and skips what another worker holds. */
export async function purgeAuditOrigins(): Promise<number> {
  let purged = 0;
  let lastId = 0;
  for (;;) {
    // An entry whose author is leaving cannot be written until the removal ends; the next run gets it.
    const { rows } = await pool.query<{ id: number }>(
      `UPDATE audit_log SET ip = NULL, user_agent = NULL
        WHERE id IN (
          SELECT id FROM audit_log al
           WHERE id > $1 AND created_at < now() - make_interval(days => $2)
             AND (ip IS NOT NULL OR user_agent IS NOT NULL)
             AND NOT EXISTS (SELECT 1 FROM users u
                              WHERE u.id = al.actor_id AND u.account_state <> 'active')
           ORDER BY id LIMIT $3 FOR UPDATE SKIP LOCKED)
        RETURNING id`,
      [lastId, AUDIT_ORIGIN_DAYS, BATCH_SIZE],
    );
    if (rows.length === 0) return purged;
    purged += rows.length;
    lastId = Math.max(...rows.map((row) => row.id));
  }
}

registerWorker(QUEUE_NAME, async () => {
  await purgeAuditOrigins();
});

/** Not scheduled in tests. */
export async function scheduleAuditOriginPurger(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE_NAME).add(
    QUEUE_NAME,
    {},
    {
      repeat: { every: 24 * 60 * 60_000 },
      jobId: QUEUE_NAME,
      removeOnComplete: true,
      removeOnFail: true,
    },
  );
}
