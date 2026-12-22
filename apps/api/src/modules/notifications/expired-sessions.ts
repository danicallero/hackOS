import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { getQueue, registerWorker } from "../../lib/queues.js";

const QUEUE_NAME = "expired-sessions-purger";

/**
 * A phone keeps its push token until its session is deleted (H51). This removes sessions that expired
 * with nobody opening the app, taking their tokens with them (`push_tokens.session_id` cascades).
 */
export const EXPIRED_SESSION_GRACE_DAYS = 7;

export async function purgeExpiredSessions(): Promise<number> {
  const { rowCount } = await pool.query(
    `DELETE FROM sessions WHERE expires_at < now() - make_interval(days => $1)`,
    [EXPIRED_SESSION_GRACE_DAYS],
  );
  return rowCount ?? 0;
}

registerWorker(QUEUE_NAME, async () => {
  await purgeExpiredSessions();
});

/** Not scheduled in tests. */
export async function scheduleExpiredSessionsPurger(): Promise<void> {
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
