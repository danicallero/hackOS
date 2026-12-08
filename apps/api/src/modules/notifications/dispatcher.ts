import type { PoolClient } from "pg";
import { config } from "../../config.js";
import { withTransaction } from "../../db/pool.js";
import { notificationDispatchTotal } from "../../lib/metrics.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { dispatchChannel, type OutboxRow } from "./channels/index.js";
import { PermanentDispatchError, SupersededDispatchError } from "./errors.js";

/**
 * Outbox dispatcher (H52, plan/07 §5.4). A repeatable BullMQ job claims due
 * `notification_outbox` rows and hands each to its channel adapter. "Due" =
 * status queued AND next_attempt_at <= now(). `FOR UPDATE SKIP LOCKED`
 * inside one transaction is what makes running several worker processes safe
 * — a row locked by one drain is invisible to a concurrent drain rather than
 * blocking it, so concurrent drains don't send the same row. A process dying
 * between the send and the commit can still repeat that one row.
 *
 * Outcomes per row:
 *   - success            -> status='sent', sent_at=now()
 *   - failure, attempts < MAX_ATTEMPTS -> attempts++, last_error set,
 *     next_attempt_at pushed out by exponential backoff (never touches status)
 *   - failure, attempts reaches MAX_ATTEMPTS, OR a PermanentDispatchError
 *     -> status='failed' — parked, never deleted, always visible via
 *     last_error for the admin/audit surface.
 *   - a SupersededDispatchError (H51/H52: the queue transition it describes
 *     is no longer current) -> status='superseded' immediately, no retry —
 *     this is not a failure, sending it would just be stale/duplicate noise.
 */

const QUEUE_NAME = "notifications-outbox";
const MAX_ATTEMPTS = 8;
const BASE_DELAY_MS = 30_000; // 30s
const MAX_DELAY_MS = 30 * 60_000; // 30min cap

function backoffDelayMs(attempts: number): number {
  const delay = BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1);
  return Math.min(delay, MAX_DELAY_MS);
}

interface DrainResult {
  claimed: number;
  sent: number;
  failed: number;
  parked: number;
  superseded: number;
}

type RowOutcome = "sent" | "failed" | "parked" | "superseded";

type ClaimedRow = { row: OutboxRow; accountState: string };

// Account removal locks the user row before deleting its outbox rows. Do
// the same first here; claiming an outbox row and then waiting for the
// user lock would deadlock against removal (outbox -> user vs user ->
// outbox). The candidate read is deliberately unlocked, and the row is
// claimed only after the user lock is held.
async function claimNextRow(client: PoolClient): Promise<ClaimedRow | null> {
  const { rows: candidates } = await client.query(
    `SELECT id, user_id
       FROM notification_outbox
       WHERE status = 'queued' AND next_attempt_at <= now()
       ORDER BY id
       LIMIT 100`,
  );
  for (const candidate of candidates as Array<{ id: number; user_id: number }>) {
    // H54: lock the user before the outbox row. Removal takes the same
    // user-first order, while SKIP LOCKED lets concurrent drains move on
    // to a different person instead of selecting the same candidate and
    // stopping after the first worker commits it.
    // A share lock still excludes removal while letting notifyMany enqueue
    // for this person during a slow send.
    const lockedUser = await client.query<{ id: number; account_state: string }>(
      `SELECT id, account_state FROM users WHERE id = $1 FOR SHARE SKIP LOCKED`,
      [candidate.user_id],
    );
    if (!lockedUser.rows[0]) continue;

    const { rows } = await client.query(
      `SELECT id, user_id, category, channel, payload, attempts, created_at
         FROM notification_outbox
        WHERE id = $1 AND status = 'queued' AND next_attempt_at <= now()
        FOR UPDATE SKIP LOCKED`,
      [candidate.id],
    );
    const row = rows[0] as OutboxRow | undefined;
    if (row) return { row, accountState: lockedUser.rows[0].account_state };
  }
  return null;
}

async function supersedeClosedAccount(client: PoolClient, row: OutboxRow): Promise<RowOutcome> {
  await client.query(
    `UPDATE notification_outbox
        SET status = 'superseded', attempts = attempts + 1,
            last_error = 'Account closed before notification delivery'
      WHERE id = $1`,
    [row.id],
  );
  notificationDispatchTotal.inc({ channel: row.channel, outcome: "superseded" });
  return "superseded";
}

async function recordDispatchFailure(
  client: PoolClient,
  row: OutboxRow,
  err: unknown,
): Promise<RowOutcome> {
  // A SQL error inside the send aborts the transaction; undo to the
  // savepoint so the attempt is still recorded. Other failures keep the
  // adapter's writes.
  await client
    .query("RELEASE SAVEPOINT send")
    .catch(() => client.query("ROLLBACK TO SAVEPOINT send"));
  if (err instanceof SupersededDispatchError) {
    await client.query(
      `UPDATE notification_outbox
       SET status = 'superseded', attempts = $2, last_error = $3
       WHERE id = $1`,
      [row.id, row.attempts + 1, err.message],
    );
    notificationDispatchTotal.inc({ channel: row.channel, outcome: "superseded" });
    return "superseded";
  }
  const message = err instanceof Error ? err.message : String(err);
  const attempts = row.attempts + 1;
  const permanent = err instanceof PermanentDispatchError;
  if (permanent || attempts >= MAX_ATTEMPTS) {
    await client.query(
      `UPDATE notification_outbox
       SET status = 'failed', attempts = $2, last_error = $3
       WHERE id = $1`,
      [row.id, attempts, message],
    );
    notificationDispatchTotal.inc({
      channel: row.channel,
      outcome: permanent ? "rejected" : "parked",
    });
    return "parked";
  }
  const delayMs = backoffDelayMs(attempts);
  await client.query(
    `UPDATE notification_outbox
     SET attempts = $2, last_error = $3, next_attempt_at = now() + make_interval(secs => $4)
     WHERE id = $1`,
    [row.id, attempts, message, delayMs / 1000],
  );
  notificationDispatchTotal.inc({ channel: row.channel, outcome: "retry" });
  return "failed";
}

/**
 * Claim and dispatch exactly one due row, in its own transaction. Committing
 * per row (rather than batching the whole tick into one transaction) bounds
 * the duplicate-send window to at most this single in-flight row if the
 * process dies mid-dispatch — that window exists at any batch size, but it
 * doesn't grow with it, which matters once `NOTIFICATION_OUTBOX_BATCH_SIZE`
 * is raised for a mass-send (docs/big-event-readiness.md): a crash no longer
 * risks re-sending everything already committed earlier in the same tick.
 */
async function claimAndDispatchOne(): Promise<RowOutcome | null> {
  return withTransaction(async (client) => {
    const claimed = await claimNextRow(client);
    if (!claimed) return null;
    const { row, accountState } = claimed;
    if (accountState !== "active") return supersedeClosedAccount(client, row);

    await client.query("SAVEPOINT send");
    try {
      await dispatchChannel(client, row);
      await client.query(
        `UPDATE notification_outbox SET status = 'sent', sent_at = now() WHERE id = $1`,
        [row.id],
      );
      notificationDispatchTotal.inc({ channel: row.channel, outcome: "sent" });
      return "sent";
    } catch (err) {
      return recordDispatchFailure(client, row, err);
    }
  });
}

/** One claim-and-dispatch pass. Exported so tests can invoke it directly instead of waiting on BullMQ repeat timing. */
export async function drainOutboxOnce(batchSize = 100): Promise<DrainResult> {
  const result: DrainResult = { claimed: 0, sent: 0, failed: 0, parked: 0, superseded: 0 };

  for (let i = 0; i < batchSize; i += 1) {
    const outcome = await claimAndDispatchOne();
    if (!outcome) break;
    result.claimed += 1;
    result[outcome] += 1;
  }

  return result;
}

registerWorker(QUEUE_NAME, async () => {
  await drainOutboxOnce(config.NOTIFICATION_OUTBOX_BATCH_SIZE);
});

/** Schedules the recurring drain. Skipped in tests, which drive drainOutboxOnce() directly. */
export async function scheduleOutboxDispatcher(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE_NAME).add(
    QUEUE_NAME,
    {},
    { repeat: { every: 5_000 }, jobId: QUEUE_NAME, removeOnComplete: true, removeOnFail: true },
  );
}
