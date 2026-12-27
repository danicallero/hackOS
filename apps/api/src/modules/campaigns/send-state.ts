import type {
  CampaignDelivery,
  CampaignSend,
  CampaignSendLeftOutReason,
  CampaignSendStatus,
  CampaignSendStopReason,
} from "@hackos/shared/campaigns";
import type { PoolClient } from "pg";
import type { Queryable } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { AUTHOR_COLUMNS, type AuthorRow, joinPerson, presentAuthor } from "./author.js";
import { readSendResults } from "./delivery-results.js";

/**
 * #1420: where the send of a delivery is. Locks are always taken in the order account, send,
 * recipient; removing an account (H54) follows the same one.
 */

/** Nobody left to send to is what ends a send, so nothing has to remember to mark it. */
const STATUS_SQL = `CASE WHEN s.stopped_at IS NOT NULL THEN 'stopped'
    WHEN EXISTS (SELECT 1 FROM campaign_send_recipients r
                  WHERE r.send_id = s.id AND r.status IN ('waiting', 'sending')) THEN 'sending'
    ELSE 'finished' END AS status`;

/** Of the ones that were sent, by the id of the delivery. */
export async function readSendStatuses(
  db: Queryable,
  deliveryIds: readonly number[],
): Promise<Map<number, CampaignDelivery["send"]>> {
  const { rows } = await db.query<{
    delivery_id: number;
    status: CampaignSendStatus;
    created_at: Date;
  }>(
    `SELECT s.delivery_id, ${STATUS_SQL}, s.created_at
       FROM campaign_sends s WHERE s.delivery_id = ANY($1::int[])`,
    [deliveryIds],
  );
  return new Map(
    rows.map(({ delivery_id, status, created_at }) => [
      delivery_id,
      { status, startedAt: created_at.toISOString() },
    ]),
  );
}

interface SendRow extends AuthorRow {
  id: number;
  revision: number;
  status: CampaignSendStatus;
  stop_reason: CampaignSendStopReason | null;
  left_out: CampaignSend["leftOut"];
  created_at: Date;
  stopped_at: Date | null;
}

interface CountRow {
  status: "waiting" | "sending" | "accepted" | "unconfirmed" | "failed" | "left_out";
  reason: CampaignSendLeftOutReason | null;
  people: number;
}

/** Null when the delivery was never sent. */
export async function readSend(db: Queryable, deliveryId: number): Promise<CampaignSend | null> {
  const { rows } = await db.query<SendRow>(
    `SELECT s.id, s.revision, ${STATUS_SQL}, s.stop_reason, s.left_out, s.created_at, s.stopped_at,
            ${AUTHOR_COLUMNS}
       FROM campaign_sends s ${joinPerson("author", "s.created_by")} WHERE s.delivery_id = $1`,
    [deliveryId],
  );
  const [send] = rows;
  if (!send) return null;
  const { rows: counts } = await db.query<CountRow>(
    `SELECT status, reason, count(*)::int AS people FROM campaign_send_recipients
      WHERE send_id = $1 GROUP BY status, reason`,
    [send.id],
  );
  const inStatus = (...statuses: CountRow["status"][]) =>
    counts
      .filter(({ status }) => statuses.includes(status))
      .reduce((total, { people }) => total + people, 0);
  const leftOut = { ...send.left_out };
  for (const { reason, people } of counts) {
    if (reason) leftOut[reason] = (leftOut[reason] ?? 0) + people;
  }
  return {
    revision: send.revision,
    status: send.status,
    stopReason: send.stop_reason,
    startedBy: presentAuthor(send),
    startedAt: send.created_at.toISOString(),
    stoppedAt: send.stopped_at?.toISOString() ?? null,
    waiting: inStatus("waiting", "sending"),
    accepted: inStatus("accepted"),
    unconfirmed: inStatus("unconfirmed"),
    failed: inStatus("failed"),
    results: await readSendResults(db, send.id),
    leftOut,
  };
}

/**
 * Nobody still waiting gets the email. A message the relay already has cannot be taken back, but if
 * the relay refuses it, it is not tried again. Does nothing to a send that finished. `actorId` is
 * null when hackOS stops it by itself.
 */
export async function stopSends(
  client: PoolClient,
  { campaignId, deliveryId }: { campaignId: number; deliveryId?: number },
  { actorId, reason }: { actorId: number | null; reason: CampaignSendStopReason },
): Promise<void> {
  const { rows: sends } = await client.query<{ id: number; delivery_id: number }>(
    `SELECT s.id, s.delivery_id FROM campaign_sends s
       JOIN campaign_deliveries d ON d.id = s.delivery_id
      WHERE d.campaign_id = $1 AND ($2::int IS NULL OR d.id = $2) AND s.stopped_at IS NULL
        AND EXISTS (SELECT 1 FROM campaign_send_recipients r
                     WHERE r.send_id = s.id AND r.status IN ('waiting', 'sending'))
      ORDER BY s.id FOR UPDATE OF s`,
    [campaignId, deliveryId ?? null],
  );
  for (const send of sends) {
    await client.query(
      "UPDATE campaign_sends SET stopped_at = now(), stop_reason = $2 WHERE id = $1",
      [send.id, reason],
    );
    const { rowCount } = await client.query(
      `UPDATE campaign_send_recipients SET status = 'left_out', reason = 'stopped'
        WHERE send_id = $1 AND status = 'waiting'`,
      [send.id],
    );
    await audit(client, {
      actorId,
      ...(actorId === null && { source: "system" }),
      entityType: "campaign_delivery",
      entityId: send.delivery_id,
      action: "send_stopped",
      reason,
      after: { campaignId, notSent: rowCount },
    });
  }
}
