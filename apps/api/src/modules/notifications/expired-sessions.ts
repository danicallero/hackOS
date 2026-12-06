import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { getQueue, registerWorker } from "../../lib/queues.js";

const QUEUE_NAME = "expired-sessions-purger";

/**
 * A phone keeps its push token until its session is deleted (H51): signing out
 * or revoking it does that at once, and so does opening the app with an expired
 * one. A session that expired with nobody opening the app is removed here after
 * a grace period, which takes its token with it (`push_tokens.session_id`
 * cascades), so an abandoned install stops counting as a device.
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

/** Schedules the daily sweep. Skipped in tests, which call purgeExpiredSessions(). */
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
