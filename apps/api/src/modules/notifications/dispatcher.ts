import { PROMOTIONAL_CATEGORY } from "@hackos/shared/notification-channels";
import type { PoolClient } from "pg";
import { config } from "../../config.js";
import { withTransaction } from "../../db/pool.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { consumeRateLimit } from "../../lib/rate-limit.js";
import { notificationDispatchTotal } from "../../runtime/metrics.js";
import { type Delivery, maxAttemptsOf, type OutboxRow, prepareDelivery } from "./channels/index.js";
import { EMAIL_TEST_CATEGORY } from "./email-senders.js";
import { PermanentDispatchError, SupersededDispatchError } from "./errors.js";

/**
 * Outbox dispatcher (H52, docs/product/rules.md §5.4). A short transaction claims one row and leases it by moving
 * `next_attempt_at` past the send; the provider is contacted with no transaction open, so a slow
 * relay cannot reach the idle-in-transaction limit (#1817). Delivery is at-least-once: the providers
 * offer no deduplication, so a process dying between send and commit repeats that row once its lease
 * ends.
 *
 * Failures back off exponentially and are parked as `failed` (never deleted) after `maxAttemptsOf` or on
 * a PermanentDispatchError; SupersededDispatchError parks as `superseded` (H51).
 *
 * Promotional email has a lane of its own (#1420): another queue and a limited pace. Thousands of
 * campaign rows can wait there for hours while account and event messages leave at once.
 *
 * Tests of a campaign email have another one: their images travel inside the message, so a few of
 * them can hold a relay for minutes.
 */

const QUEUE_NAME = "notifications-outbox";
const PROMOTIONAL_QUEUE_NAME = "notifications-promotional";
const TEST_QUEUE_NAME = "notifications-email-tests";
const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 30 * 60_000;
/** Longer than an SMTP send whose every step nears its own timeout (channels/email-adapters/smtp.ts). */
const SEND_LEASE_MS = 5 * 60_000;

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

type LeasedRow = OutboxRow & { leased_until: string };

const ACTIVE_USER = "u.account_state = 'active'";

type Lane = "operational" | "promotional" | "tests";

/** The first two start with the text of the partial indexes of migration 1057. */
const LANE_SQL: Record<Lane, string> = {
  operational: `o.category <> '${PROMOTIONAL_CATEGORY}' AND o.category <> '${EMAIL_TEST_CATEGORY}'`,
  promotional: `o.category = '${PROMOTIONAL_CATEGORY}'`,
  tests: `o.category = '${EMAIL_TEST_CATEGORY}'`,
};

// Account removal locks the user before deleting its outbox rows, so claiming a row first would
// deadlock against it. The candidate read is unlocked; the row is claimed under the user lock.
// Rows of an account being removed stay unclaimed: its removal deletes them (H54).
async function claimNextRow(client: PoolClient, lane: Lane): Promise<LeasedRow | null> {
  const { rows: candidates } = await client.query<{ id: number; user_id: number }>(
    `SELECT o.id, o.user_id
       FROM notification_outbox o
       JOIN users u ON u.id = o.user_id
      WHERE o.status = 'queued' AND o.next_attempt_at <= now() AND ${LANE_SQL[lane]}
        AND ${ACTIVE_USER}
      ORDER BY o.id
      LIMIT 100`,
  );
  for (const candidate of candidates) {
    // SKIP LOCKED lets concurrent drains move on to a different person instead of selecting the
    // same candidate. A share lock still excludes removal while letting notifyMany enqueue.
    const lockedUser = await client.query(
      `SELECT 1 FROM users u WHERE u.id = $1 AND ${ACTIVE_USER} FOR SHARE SKIP LOCKED`,
      [candidate.user_id],
    );
    if (!lockedUser.rows[0]) continue;

    const { rows } = await client.query<LeasedRow>(
      `UPDATE notification_outbox
          SET next_attempt_at = now() + make_interval(secs => $2)
        WHERE id = (
          SELECT id FROM notification_outbox
           WHERE id = $1 AND status = 'queued' AND next_attempt_at <= now()
           FOR UPDATE SKIP LOCKED
        )
        RETURNING id, user_id, category, channel, payload, attempts, created_at,
                  next_attempt_at::text AS leased_until`,
      [candidate.id, SEND_LEASE_MS / 1000],
    );
    if (rows[0]) return rows[0];
  }
  return null;
}

/** A failure reported after the lease ended must not undo what a later attempt recorded. */
const LEASE_HELD = "status = 'queued' AND next_attempt_at = $4::timestamptz";

async function recordDispatchFailure(
  client: PoolClient,
  row: LeasedRow,
  err: unknown,
): Promise<RowOutcome> {
  if (err instanceof SupersededDispatchError) {
    await client.query(
      `UPDATE notification_outbox
       SET status = 'superseded', attempts = $2, last_error = $3
       WHERE id = $1 AND ${LEASE_HELD}`,
      [row.id, row.attempts + 1, err.message, row.leased_until],
    );
    notificationDispatchTotal.inc({ channel: row.channel, outcome: "superseded" });
    return "superseded";
  }
  const message = err instanceof Error ? err.message : String(err);
  const attempts = row.attempts + 1;
  const permanent = err instanceof PermanentDispatchError;
  if (permanent || attempts >= maxAttemptsOf(row)) {
    await client.query(
      `UPDATE notification_outbox
       SET status = 'failed', attempts = $2, last_error = $3
       WHERE id = $1 AND ${LEASE_HELD}`,
      [row.id, attempts, message, row.leased_until],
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
     SET attempts = $2, last_error = $3, next_attempt_at = now() + make_interval(secs => $5)
     WHERE id = $1 AND ${LEASE_HELD}`,
    [row.id, attempts, message, row.leased_until, delayMs / 1000],
  );
  notificationDispatchTotal.inc({ channel: row.channel, outcome: "retry" });
  return "failed";
}

type Claim = { row: LeasedRow; deliver: Delivery };

async function claimAndPrepare(client: PoolClient, lane: Lane): Promise<Claim | RowOutcome | null> {
  const row = await claimNextRow(client, lane);
  if (!row) return null;
  await client.query("SAVEPOINT prepare");
  try {
    return { row, deliver: await prepareDelivery(client, row) };
  } catch (err) {
    await client.query("ROLLBACK TO SAVEPOINT prepare");
    return recordDispatchFailure(client, row, err);
  }
}

/** Same user-first lock order as the claim. A closed account has nothing left to record (H54). */
async function settle(row: LeasedRow, record: (client: PoolClient) => Promise<void>) {
  await withTransaction(async (client) => {
    const active = await client.query(
      `SELECT 1 FROM users u WHERE u.id = $1 AND ${ACTIVE_USER} FOR SHARE`,
      [row.user_id],
    );
    if (active.rows[0]) await record(client);
  });
}

/**
 * Commits per row so a crash repeats at most the in-flight row, however large the batch is
 * (docs/operations/big-event-readiness.md).
 */
async function claimAndDispatchOne(lane: Lane): Promise<RowOutcome | null> {
  const claim = await withTransaction((client) => claimAndPrepare(client, lane));
  if (claim === null || typeof claim === "string") return claim;
  const { row, deliver } = claim;
  try {
    await deliver();
  } catch (err) {
    let outcome: RowOutcome = "failed";
    await settle(row, async (client) => {
      outcome = await recordDispatchFailure(client, row, err);
    });
    return outcome;
  }
  await settle(row, async (client) => {
    await client.query(
      `UPDATE notification_outbox SET status = 'sent', sent_at = now()
        WHERE id = $1 AND status = 'queued'`,
      [row.id],
    );
  });
  notificationDispatchTotal.inc({ channel: row.channel, outcome: "sent" });
  return "sent";
}

const emptyResult = (): DrainResult => ({
  claimed: 0,
  sent: 0,
  failed: 0,
  parked: 0,
  superseded: 0,
});

async function drain(lane: Lane, batchSize: number): Promise<DrainResult> {
  const result = emptyResult();

  for (let i = 0; i < batchSize; i += 1) {
    const outcome = await claimAndDispatchOne(lane);
    if (!outcome) break;
    result.claimed += 1;
    result[outcome] += 1;
  }

  return result;
}

/** Exported, like the next one, so tests do not wait on BullMQ repeat timing. */
export const drainOutboxOnce = (batchSize = 100) => drain("operational", batchSize);

export const drainEmailTestsOnce = (batchSize = 100) => drain("tests", batchSize);

const PACE_WINDOW_SECONDS = 10;
/** More than what fits in a tick only when most rows have nothing to send, as in a stopped send. */
const PROMOTIONAL_BATCH = 1_000;

/** Shared by every worker process, whatever number of them there is. */
async function mayContactRelay(): Promise<boolean> {
  const max = Math.ceil((config.CAMPAIGN_EMAIL_PER_MINUTE * PACE_WINDOW_SECONDS) / 60);
  const rule = { windowSeconds: PACE_WINDOW_SECONDS, max };
  return (await consumeRateLimit("campaign-email-pace", "relay", rule)).allowed;
}

/** Only `signal` or the pace cut it short: what is left waits for the next tick. */
export async function drainPromotionalOnce(signal?: AbortSignal): Promise<DrainResult> {
  const result = emptyResult();
  let isAllowed = false;
  while (result.claimed < PROMOTIONAL_BATCH && !signal?.aborted) {
    isAllowed ||= await mayContactRelay();
    if (!isAllowed) break;
    const outcome = await claimAndDispatchOne("promotional");
    if (!outcome) break;
    result.claimed += 1;
    result[outcome] += 1;
    // A superseded row contacted nobody, so its turn is for the next one.
    isAllowed = outcome === "superseded";
  }
  return result;
}

registerWorker(QUEUE_NAME, async () => {
  await drainOutboxOnce(config.NOTIFICATION_OUTBOX_BATCH_SIZE);
});

registerWorker(PROMOTIONAL_QUEUE_NAME, async (_job, _token, signal) => {
  await drainPromotionalOnce(signal);
});

registerWorker(TEST_QUEUE_NAME, async () => {
  await drainEmailTestsOnce(config.NOTIFICATION_OUTBOX_BATCH_SIZE);
});

/** Not scheduled in tests. */
export async function scheduleOutboxDispatcher(): Promise<void> {
  if (config.isTest) return;
  for (const name of [QUEUE_NAME, PROMOTIONAL_QUEUE_NAME, TEST_QUEUE_NAME]) {
    await getQueue(name).add(
      name,
      {},
      { repeat: { every: 5_000 }, jobId: name, removeOnComplete: true, removeOnFail: true },
    );
  }
}
