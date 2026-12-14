import { isMealActivityKind } from "@hackos/shared/activity-kinds";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS } from "@hackos/shared/events";
import type { Job } from "bullmq";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { AppError, BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.js";
import { fixtureSubjectScopeErrors } from "../../lib/fixture-subject-scope.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { broadcast } from "../../lib/sse.js";
import { logisticsTopicForFixture } from "./active-broadcast.js";
import { activityScan } from "./activities.js";
import { assertBadgeScanTimestamp, resolveByBadges } from "./badge.js";

const QUEUE_NAME = "logistics.meal-scans";

interface MealScanJob {
  batchId: number;
}

type LockedBadge = { badge_id: string | null; badge_assigned_at: Date | null };

async function shareLockUsers(client: Queryable, userIds: number[]) {
  if (userIds.length === 0) return new Map<number, LockedBadge>();
  const { rows } = await client.query<LockedBadge & { id: number }>(
    `SELECT id, CASE WHEN badge_event_key = current_edition() THEN badge_id END AS badge_id,
            badge_assigned_at FROM users
      WHERE id = ANY($1::int[]) AND account_state = 'active' AND anonymized_at IS NULL
      ORDER BY id
      FOR SHARE`,
    [userIds],
  );
  return new Map<number, LockedBadge>(rows.map((row) => [row.id, row]));
}

// H54: validate and share-lock every badge before persisting the offline
// inbox row. Removal takes the same user row lock, so a stale device
// cannot create a new identifying batch item after closure begins.
async function lockBadgeOwners(client: Queryable, actorId: number, scans: { badgeId: string }[]) {
  const badgeIds = [...new Set(scans.map((scan) => scan.badgeId))].sort((a, b) =>
    a.localeCompare(b),
  );
  const resolved = await resolveByBadges(client, badgeIds);
  const userIds = [...resolved.values()].filter((v): v is number => typeof v === "number");
  const locked = await shareLockUsers(client, userIds);
  const scopeErrors = await fixtureSubjectScopeErrors(client, actorId, userIds);

  // Per badge, in sorted order: resolution, then lock/revocation, then
  // fixture scope; the first failure wins.
  const owners = new Map<string, { userId: number; badgeAssignedAt: Date | null }>();
  for (const badgeId of badgeIds) {
    const userId = resolved.get(badgeId) as number | AppError;
    if (typeof userId !== "number") throw userId;
    const lockedOwner = locked.get(userId);
    if (!lockedOwner || lockedOwner.badge_id !== badgeId) {
      throw new AppError(409, "badge_revoked", "This badge has been revoked", {
        code: ERROR_REASONS.BADGE_REVOKED,
      });
    }
    const scopeError = scopeErrors.get(userId);
    if (scopeError) throw scopeError;
    owners.set(badgeId, { userId, badgeAssignedAt: lockedOwner.badge_assigned_at });
  }
  return owners;
}

export async function enqueueMealScanBatch(
  actorId: number,
  activityId: number,
  input: {
    deviceId: string;
    scans: Array<{
      clientScanId: string;
      badgeId: string;
      allowRepeat: boolean;
      scannedAt?: Date;
    }>;
  },
) {
  const activity = await pool.query(
    `SELECT category, event_key = current_edition() AS in_current_edition
       FROM activities WHERE id = $1`,
    [activityId],
  );
  if (!activity.rows[0]) throw new NotFoundError("Activity not found");
  if (!activity.rows[0].in_current_edition) {
    throw new ConflictError("This activity belongs to another edition", { activityId });
  }
  if (!isMealActivityKind(activity.rows[0].category)) {
    throw new BadRequestError("Offline meal queue only accepts meal activities", { activityId });
  }

  const batch = await withTransaction(async (client) => {
    const actor = await client.query<{ is_test_account: boolean }>(
      `SELECT is_test_account FROM users WHERE id = $1 FOR SHARE`,
      [actorId],
    );
    if (!actor.rows[0]) throw new NotFoundError("User not found");
    const fixtureMarker = actor.rows[0].is_test_account;

    const owners = await lockBadgeOwners(client, actorId, input.scans);
    for (const scan of input.scans) {
      const owner = owners.get(scan.badgeId);
      if (!owner) throw new NotFoundError("Badge not recognized");
      assertBadgeScanTimestamp(scan.scannedAt, owner.badgeAssignedAt);
    }

    const b = await client.query(
      `INSERT INTO meal_scan_batches (activity_id, device_id, submitted_by, is_test_account)
       VALUES ($1, $2, $3, $4)
       RETURNING id, status`,
      [activityId, input.deviceId, actorId, fixtureMarker],
    );
    const batchId = b.rows[0].id as number;

    const inserted = await client.query(
      `INSERT INTO meal_scan_batch_items
         (batch_id, activity_id, device_id, client_scan_id, badge_id, allow_repeat, scanned_at)
       SELECT $1::int, $2::int, $3::text, t.client_scan_id, t.badge_id, t.allow_repeat, t.scanned_at
         FROM unnest($4::text[], $5::text[], $6::boolean[], $7::timestamptz[])
              WITH ORDINALITY AS t(client_scan_id, badge_id, allow_repeat, scanned_at, ord)
        ORDER BY t.ord
       ON CONFLICT (device_id, client_scan_id) DO NOTHING`,
      [
        batchId,
        activityId,
        input.deviceId,
        input.scans.map((scan) => scan.clientScanId),
        input.scans.map((scan) => scan.badgeId),
        input.scans.map((scan) => scan.allowRepeat),
        input.scans.map((scan) => scan.scannedAt ?? null),
      ],
    );
    const accepted = inserted.rowCount ?? 0;
    const duplicate = input.scans.length - accepted;

    // H25: a resent scan may belong to a batch whose job was never queued or
    // gave up; queue it again before the client is told it was accepted.
    const unfinished = await client.query<{ batch_id: number }>(
      `SELECT DISTINCT batch_id FROM meal_scan_batch_items
        WHERE device_id = $1 AND client_scan_id = ANY($2::text[])
          AND status IN ('pending', 'processing') AND batch_id <> $3`,
      [input.deviceId, input.scans.map((scan) => scan.clientScanId), batchId],
    );

    return { batchId, accepted, duplicate, unfinished: unfinished.rows.map((r) => r.batch_id) };
  });

  const { unfinished, ...summary } = batch;
  for (const batchId of [batch.batchId, ...unfinished]) {
    await getQueue(QUEUE_NAME).add(
      `batch:${batchId}`,
      { batchId },
      {
        attempts: 10,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: true,
        removeOnFail: { age: 24 * 60 * 60, count: 1_000 },
      },
    );
  }
  return { ...summary, queued: true };
}

interface BatchItemRow {
  id: number;
  activity_id: number;
  device_id: string;
  client_scan_id: string;
  badge_id: string;
  allow_repeat: boolean;
  scanned_at: Date | null;
}

type ItemOutcome = { kind: "processed" } | { kind: "failed" } | { kind: "retry"; error: unknown };

const STALE_BADGE_CODES = [
  "badge_revoked",
  "badge_unknown",
  "badge_scan_before_assignment",
  "not_found",
];

async function claimBatchItems(batchId: number): Promise<BatchItemRow[]> {
  return withTransaction(async (client) => {
    await client.query(`UPDATE meal_scan_batches SET status = 'processing' WHERE id = $1`, [
      batchId,
    ]);
    const claimed = await client.query(
      `SELECT id, activity_id, device_id, client_scan_id, badge_id, allow_repeat, scanned_at
         FROM meal_scan_batch_items
        WHERE batch_id = $1 AND status IN ('pending', 'processing')
        ORDER BY id ASC
        FOR UPDATE`,
      [batchId],
    );
    if (claimed.rows.length > 0) {
      await client.query(
        `UPDATE meal_scan_batch_items
            SET status = 'processing'
          WHERE id = ANY($1::int[])`,
        [claimed.rows.map((r: { id: number }) => r.id)],
      );
    }
    return claimed.rows;
  });
}

async function recordItemFailure(row: BatchItemRow, err: unknown): Promise<ItemOutcome> {
  // A stale offline badge must not remain in the central inbox after the
  // account was closed. There is no audit value in keeping an unprocessed
  // raw badge identifier once it can no longer resolve to a participant.
  if (err instanceof AppError && STALE_BADGE_CODES.includes(err.code)) {
    await pool.query(`DELETE FROM meal_scan_batch_items WHERE id = $1`, [row.id]);
    return { kind: "failed" };
  }
  // H25: the client already dropped this scan, so keep it for the job retry.
  if (!(err instanceof AppError) || err.statusCode >= 500) {
    console.error("[meal-scans] item processing failed", row.id, err);
    await pool.query(
      `UPDATE meal_scan_batch_items SET status = 'pending'
        WHERE id = $1 AND status = 'processing'`,
      [row.id],
    );
    return { kind: "retry", error: err };
  }
  const error = { code: err.code, message: err.message, details: err.details ?? null };
  await pool.query(
    `UPDATE meal_scan_batch_items
        SET status = 'failed', badge_id = NULL, error = $2::jsonb, processed_at = now()
      WHERE id = $1`,
    [row.id, JSON.stringify(error)],
  );
  return { kind: "failed" };
}

async function processBatchItem(
  row: BatchItemRow,
  submittedBy: number | null,
): Promise<ItemOutcome> {
  try {
    const result = await activityScan(submittedBy, row.activity_id, {
      badgeId: row.badge_id,
      allowRepeat: row.allow_repeat,
      scannedAt: row.scanned_at ?? undefined,
      sourceDeviceId: row.device_id,
      sourceScanId: row.client_scan_id,
    });
    // The response card is useful to the live scanner but is not an audit
    // field. Storing it here would retain the participant's name and
    // dietary information in the offline inbox after processing.
    const storedResult = {
      registered: result.body.registered,
      firstTime: result.body.firstTime,
      repeat: result.body.repeat,
      timesEaten: result.body.timesEaten,
      ...(result.body.message ? { message: result.body.message } : {}),
    };
    await pool.query(
      `UPDATE meal_scan_batch_items
          SET status = 'processed', badge_id = NULL, result = $2::jsonb, processed_at = now()
        WHERE id = $1`,
      [row.id, JSON.stringify(storedResult)],
    );
    return { kind: "processed" };
  } catch (err) {
    return recordItemFailure(row, err);
  }
}

function finalBatchStatus(processed: number, failed: number): "processed" | "failed" | "partial" {
  if (failed === 0) return "processed";
  return processed === 0 ? "failed" : "partial";
}

export async function processMealScanBatch(job: Job<MealScanJob>) {
  const batchId = job.data.batchId;
  const batch = await pool.query(
    `SELECT b.activity_id, b.submitted_by, b.is_test_account
       FROM meal_scan_batches b
      WHERE b.id = $1`,
    [batchId],
  );
  if (!batch.rows[0]) throw new NotFoundError("Meal scan batch not found");

  // Batch notifications are identity-bearing through their batch id even
  // though the payload contains only counters. The marker is captured at
  // enqueue so scrubbing submitted_by cannot reclassify the batch as real.
  const fixtureMarker = batch.rows[0].is_test_account === true;

  const rows = await claimBatchItems(batchId);

  let processed = 0;
  let failed = 0;
  let retryable: unknown;
  for (const row of rows) {
    const outcome = await processBatchItem(row, batch.rows[0].submitted_by as number | null);
    if (outcome.kind === "processed") processed += 1;
    else if (outcome.kind === "failed") failed += 1;
    else retryable = outcome.error;
  }

  if (retryable) {
    await pool.query(`UPDATE meal_scan_batches SET status = 'pending' WHERE id = $1`, [batchId]);
    throw retryable;
  }

  const status = finalBatchStatus(processed, failed);
  await pool.query(`UPDATE meal_scan_batches SET status = $2 WHERE id = $1`, [batchId, status]);
  const payload = { batchId, status, processed, failed };
  await broadcast(
    logisticsTopicForFixture(fixtureMarker),
    EVENTS.LOGISTICS_MEAL_SCAN_BATCH,
    payload,
  );
  return payload;
}

registerWorker(QUEUE_NAME, processMealScanBatch);
