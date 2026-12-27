import {
  CAMPAIGN_SCHEDULE_WINDOW_MINUTES,
  isCampaignAudienceSurprise,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import { config } from "../../config.js";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { createAuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { withClosedEditionWrites } from "../../lib/edition.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { liveUserSql } from "../../lib/sql-predicates.js";
import { AppError, ConflictError, ForbiddenError } from "../../runtime/errors.js";
import { captureError } from "../../runtime/logging.js";
import { runWithRequestContext } from "../../runtime/request-context.js";
import { notifyMany } from "../notifications/service.js";
import { readScope } from "./audience.js";
import { assertEditionOpen } from "./renders.js";
import { startSend } from "./sends.js";

/**
 * #1420: starts each scheduled send when its time comes. Starting only writes to the database, so
 * one transaction does it whole: a worker that dies leaves nothing behind and another one repeats
 * it, and nothing has to be leased.
 */
const QUEUE = "campaign-scheduled-sends";
const TICK_MS = 5_000;

/** With its edition closed or nobody to answer for it, a schedule ends without waiting. */
const IS_DUE = `s.status = 'scheduled' AND (s.send_at <= now() OR s.scheduled_by IS NULL
  OR s.event_key IN (SELECT event_key FROM editions WHERE status = 'closed'))`;

interface Candidate {
  id: number;
  eventKey: string;
  campaignId: number;
  scheduledBy: number | null;
}

interface DueSend {
  id: number;
  campaignId: number;
  deliveryId: number;
  deliveryName: string;
  revision: number;
  confirmed: number;
  scheduledBy: number | null;
  isMissed: boolean;
}

/**
 * Locks in the order account, campaign, schedule: removing an account (H54) starts with its own.
 * Null when another worker started it, or a person canceled or moved it, a moment before.
 */
async function lockDue(
  client: PoolClient,
  { id, campaignId, scheduledBy }: Candidate,
): Promise<DueSend | null> {
  await client.query("SELECT 1 FROM users WHERE id = $1 FOR SHARE", [scheduledBy]);
  await client.query("SELECT 1 FROM campaigns c WHERE c.id = $1 FOR UPDATE", [campaignId]);
  const { rows } = await client.query<DueSend>(
    `SELECT s.id, d.campaign_id AS "campaignId", d.id AS "deliveryId", d.name AS "deliveryName",
            s.revision, s.confirmed_recipients AS confirmed, s.scheduled_by AS "scheduledBy",
            s.send_at < now() - interval '1 minute' * $2 AS "isMissed"
       FROM campaign_scheduled_sends s JOIN campaign_deliveries d ON d.id = s.delivery_id
      WHERE s.id = $1 AND ${IS_DUE} FOR UPDATE OF s`,
    [id, CAMPAIGN_SCHEDULE_WINDOW_MINUTES],
  );
  return rows[0] ?? null;
}

async function start(client: PoolClient, due: DueSend): Promise<void> {
  const { id, deliveryId, scheduledBy: actorId, revision, confirmed, isMissed } = due;
  await assertEditionOpen(client);
  const scheduler = createAuthorizationContext(actorId, client);
  if (!(await userHasCapability(scheduler, CAPABILITIES.CAMPAIGNS_SEND))) {
    throw new ForbiddenError("Whoever scheduled it cannot send campaigns now", {
      code: ERROR_REASONS.CAMPAIGN_SCHEDULE_UNAUTHORIZED,
    });
  }
  if (isMissed) {
    throw new ConflictError("Its time passed too long ago", {
      code: ERROR_REASONS.CAMPAIGN_SCHEDULE_MISSED,
    });
  }
  await client.query(
    "UPDATE campaign_scheduled_sends SET status = 'started', finished_at = now() WHERE id = $1",
    [id],
  );
  await startSend(client, deliveryId, {
    ...{ actorId, revision, source: "system" },
    accepts: (recipients) => !isCampaignAudienceSurprise(confirmed, recipients),
  });
}

/** Null when it started. Otherwise nothing of the attempt is left, only the locks. */
async function reasonNotToStart(client: PoolClient, due: DueSend): Promise<string | null> {
  await client.query("SAVEPOINT scheduled_send");
  try {
    await start(client, due);
    return null;
  } catch (error) {
    // Anything else is a failure of ours: the next tick tries again, until the window ends.
    if (!(error instanceof AppError) || error.statusCode >= 500) throw error;
    await client.query("ROLLBACK TO SAVEPOINT scheduled_send");
    const code = error.details?.code;
    return typeof code === "string" ? code : error.code;
  }
}

/** Whoever scheduled it or, if they cannot do anything about it now, everyone who can. */
async function peopleToTell(
  client: PoolClient,
  { campaignId, scheduledBy }: DueSend,
): Promise<{ userIds: number[]; synthetic: boolean }> {
  const { synthetic } = await readScope(client, campaignId);
  const { rows } = await client.query<{ id: number }>(
    `SELECT u.id FROM users u
      WHERE ${liveUserSql("u")} AND u.is_test_account = $1 AND EXISTS (
        SELECT 1 FROM user_effective_capabilities c
         WHERE c.user_id = u.id AND c.capability = ANY($2::text[]))
      ORDER BY u.id`,
    [synthetic, [CAPABILITIES.CAMPAIGNS_SEND, CAPABILITIES.ADMIN_ALL]],
  );
  const able = rows.map(({ id }) => id);
  const isAble = scheduledBy !== null && able.includes(scheduledBy);
  return { userIds: isAble ? [scheduledBy] : able, synthetic };
}

async function fail(client: PoolClient, due: DueSend, reason: string): Promise<void> {
  const { id, campaignId, deliveryId, deliveryName, revision, scheduledBy } = due;
  await client.query(
    `UPDATE campaign_scheduled_sends SET status = 'failed', error = $2, finished_at = now()
      WHERE id = $1`,
    [id, reason],
  );
  await audit(client, {
    actorId: scheduledBy,
    source: "system",
    entityType: "campaign_delivery",
    entityId: deliveryId,
    action: "send_schedule_failed",
    reason,
    after: { campaignId, scheduledSendId: id, revision },
  });
  const { userIds, synthetic } = await peopleToTell(client, due);
  await notifyMany(
    client,
    userIds.map((userId) => ({
      userId,
      category: "campaigns",
      payload: {
        ...{ template: "campaign.scheduleFailed", vars: { deliveryName, reasonCode: reason } },
        ...{ kind: "schedule_failed", campaignId, deliveryId },
      },
      fixtureMarker: synthetic,
    })),
  );
}

const attend = (candidate: Candidate): Promise<void> =>
  withTransaction(async (client) => {
    const due = await lockDue(client, candidate);
    if (!due) return;
    const reason = await reasonNotToStart(client, due);
    if (reason) await withClosedEditionWrites(client, () => fail(client, due, reason));
  });

/** One tick: attends everything that is due. `stopping` leaves the rest for another worker. */
export async function processScheduledSends(stopping?: AbortSignal): Promise<void> {
  // Of any edition, as in the other campaign workers.
  const { rows } = await pool.query<Candidate>(
    `SELECT s.id, s.event_key AS "eventKey", d.campaign_id AS "campaignId",
            s.scheduled_by AS "scheduledBy"
       FROM campaign_scheduled_sends s JOIN campaign_deliveries d ON d.id = s.delivery_id
      WHERE ${IS_DUE} ORDER BY s.send_at, s.id`,
  );
  for (const candidate of rows) {
    if (stopping?.aborted) return;
    try {
      await runWithRequestContext({ edition: candidate.eventKey }, () => attend(candidate));
    } catch (error) {
      captureError("worker", error, { queue: QUEUE, scheduledSendId: candidate.id });
    }
  }
}

registerWorker(QUEUE, (_job, _token, signal) => processScheduledSends(signal));

export async function scheduleCampaignScheduledSends(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE).add(
    QUEUE,
    {},
    { repeat: { every: TICK_MS }, jobId: QUEUE, removeOnComplete: true, removeOnFail: true },
  );
}
