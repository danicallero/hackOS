import type { CampaignSendResults } from "@hackos/shared/campaigns";
import type { PoolClient } from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { withClosedEditionWrites } from "../../lib/edition.js";
import {
  announcePromotionalChoice,
  stopMailToAddress,
  stopPromotionalMail,
} from "../notifications/promotional-consent.js";
import {
  MAIL_RESULTS,
  type MailReport,
  type MailResult,
} from "../notifications/ses-events/mail-report.js";

/**
 * H52, #1420: what the mail service says happened to a campaign email after it took it. Reports are
 * repeated, arrive in any order and can come days later, with the edition closed.
 */

interface ReportedMessage {
  id: string;
  user_id: number | null;
}

/** Of any edition. The key stands in for the id until the sender saves it, if it ever does. */
async function findMessage({
  messageId,
  trackingKey,
}: MailReport): Promise<ReportedMessage | undefined> {
  const { rows } = await pool.query<ReportedMessage>(
    `SELECT id, user_id FROM campaign_send_recipients
      WHERE provider_message_id = $1 OR (message_key = $2 AND provider_message_id IS NULL)`,
    [messageId, trackingKey],
  );
  return rows[0];
}

/**
 * False when an equal or more serious result was already there. A report proves that the mail
 * service took the message, whatever hackOS believed.
 */
async function saveResult(
  client: PoolClient,
  id: string,
  { messageId, result }: MailReport,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE campaign_send_recipients
        SET status = 'accepted', reason = NULL, result = $2,
            provider_message_id = CASE WHEN user_id IS NOT NULL THEN $3 END
      WHERE id = $1 AND (result IS NULL
        OR array_position($4::text[], result) < array_position($4::text[], $2::text))`,
    [id, result, messageId, MAIL_RESULTS],
  );
  return rowCount === 1;
}

/** Accounts are locked before the recipient, like everywhere else. True when consent changed. */
async function applyReport(
  client: PoolClient,
  { id, user_id: userId }: ReportedMessage,
  report: MailReport,
): Promise<boolean> {
  if (report.result === "bounced_permanent" && report.address) {
    await stopMailToAddress(client, report.address);
  }
  if (report.result === "complained" && userId !== null) {
    await client.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [userId]);
  }
  const isNew = await saveResult(client, id, report);
  // Once per message: a repeated report must not undo consent given again later.
  if (!isNew || report.result !== "complained" || userId === null) return false;
  return stopPromotionalMail(client, userId, "complaint");
}

/** Does nothing for a message that is not of a campaign: account and event email share the topic. */
export async function recordMailReport(report: MailReport): Promise<void> {
  const message = await findMessage(report);
  if (!message) return;
  const hasStopped = await withTransaction((client) =>
    withClosedEditionWrites(client, () => applyReport(client, message, report)),
  );
  if (message.user_id !== null) await announcePromotionalChoice(message.user_id, hasStopped);
}

/** Null when the mail service reports on nobody of this send: that is no evidence, not zero. */
export async function readSendResults(
  db: Queryable,
  sendId: number,
): Promise<CampaignSendResults | null> {
  const { rows } = await db.query<{ result: MailResult | null; people: number }>(
    `SELECT result, count(*)::int AS people FROM campaign_send_recipients
      WHERE send_id = $1 AND (result IS NOT NULL OR provider_message_id IS NOT NULL)
      GROUP BY result`,
    [sendId],
  );
  if (rows.length === 0) return null;
  const having = (wanted: MailResult | null) =>
    rows.find(({ result }) => result === wanted)?.people ?? 0;
  return {
    delivered: having("delivered"),
    bouncedTemporary: having("bounced_temporary"),
    bouncedPermanent: having("bounced_permanent"),
    rejected: having("rejected"),
    complained: having("complained"),
    unreported: having(null),
  };
}
