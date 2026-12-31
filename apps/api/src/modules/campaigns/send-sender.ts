import { campaignEmailPurpose } from "@hackos/shared/campaign-audience";
import type {
  CampaignDeliveryDetail,
  CampaignDeliveryProblem,
  CampaignSendStopReason,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import { withClosedEditionWrites } from "../../lib/edition.js";
import { getRequestContext, runWithRequestContext } from "../../runtime/request-context.js";
import { sendRenderedEmail } from "../notifications/channels/email.js";
import { registerEmailSender } from "../notifications/email-senders.js";
import {
  PermanentDispatchError,
  SupersededDispatchError,
  UnconfirmedDispatchError,
} from "../notifications/errors.js";
import type { EmailPayload } from "../notifications/templates.js";
import {
  promotionalMailHeaders,
  signUnsubscribeToken,
  unsubscribePageUrl,
} from "../notifications/unsubscribe-link.js";
import { leftOutNow, readScope } from "./audience.js";
import { findDelivery } from "./deliveries.js";
import { emailFor } from "./email-render.js";
import { placeLinkOf } from "./place-link.js";
import { stopSends } from "./send-state.js";

/**
 * #1420: one message of a send, at most once. The person is marked `sending` before the relay is
 * contacted, so an attempt that finds that mark knows another one may have delivered it and gives
 * up as `unconfirmed`: a missing campaign email is better than the same one twice.
 */
const CAMPAIGN_EMAIL_TEMPLATE = "campaign.email";

export const campaignEmailPayload = (sendId: number): EmailPayload => ({
  template: CAMPAIGN_EMAIL_TEMPLATE,
  vars: { sendId },
});

/** H18, H60: what a file shows that nobody outside may see now. */
const HIDDEN: readonly CampaignDeliveryProblem["reason"][] = [
  "name_not_public",
  "result_not_public",
  "company_not_public",
  "source_unknown",
];

interface Recipient {
  id: string;
  userId: number;
  messageKey: string | null;
  sendId: number;
  campaignId: number;
  deliveryId: number;
  eventKey: string;
  isEditionClosed: boolean;
}

async function findRecipient(userId: number, sendId: unknown): Promise<Recipient> {
  // Of any edition: the dispatcher works for all of them.
  const { rows } = await pool.query<Recipient>(
    `SELECT r.id, r.user_id AS "userId", r.message_key AS "messageKey",
            s.id AS "sendId", d.campaign_id AS "campaignId",
            d.id AS "deliveryId", s.event_key AS "eventKey", e.status = 'closed' AS "isEditionClosed"
       FROM campaign_send_recipients r JOIN campaign_sends s ON s.id = r.send_id
       JOIN campaign_deliveries d ON d.id = s.delivery_id
       JOIN editions e ON e.event_key = s.event_key
      WHERE r.send_id = $1 AND r.user_id = $2 AND r.status IN ('waiting', 'sending')`,
    [sendId, userId],
  );
  if (!rows[0]) throw new SupersededDispatchError("Nobody waits for this campaign email");
  return rows[0];
}

/** Something the whole send needs is gone, so it ends here for everyone. */
async function stopForEveryone(
  { id, campaignId, deliveryId }: Recipient,
  reason: CampaignSendStopReason,
): Promise<never> {
  await record(async (client) => {
    await stopSends(client, { campaignId, deliveryId }, { actorId: null, reason });
    // Only an earlier attempt that never came back is still there; everyone waiting was left out.
    await settle(client, id, "unconfirmed");
  });
  throw new SupersededDispatchError(`The send was stopped: ${reason}`);
}

type Outcome = "waiting" | "sending" | "accepted" | "unconfirmed" | "failed" | "left_out";

/** What is known for sure stays. An `unconfirmed` one can still turn out to be accepted. */
const settle = (client: PoolClient, id: string, status: Outcome, reason: string | null = null) =>
  client.query(
    `UPDATE campaign_send_recipients SET status = $2, reason = $3
      WHERE id = $1 AND status IN ('waiting', 'sending', 'unconfirmed')`,
    [id, status, reason],
  );

interface Person {
  email: string;
  language: Language;
  /** H15: only who has a place to give back. */
  placeUrl?: string;
}

/** Marks the person as being sent to, unless they should not receive it any more. */
async function claim(
  client: PoolClient,
  { id, userId, campaignId, eventKey }: Recipient,
  { audience = null }: CampaignDeliveryDetail,
): Promise<Person | string> {
  // Withdrawing consent and removing the account wait for this lock or are seen by the check.
  const { rows: people } = await client.query<{ email: string; language: Language }>(
    "SELECT email, language FROM users WHERE id = $1 FOR SHARE",
    [userId],
  );
  const { rows: locked } = await client.query<{ status: Outcome }>(
    "SELECT status FROM campaign_send_recipients WHERE id = $1 FOR UPDATE",
    [id],
  );
  const status = locked[0]?.status;
  if (status === "sending") {
    await settle(client, id, "unconfirmed");
    return "An earlier attempt may have delivered it";
  }
  const [person] = people;
  if (status !== "waiting" || !person) return "The send was stopped";
  const { synthetic } = await readScope(client, campaignId);
  const purpose = campaignEmailPurpose(audience);
  const reason = (await leftOutNow(client, [userId], synthetic, purpose)).get(userId);
  if (reason) {
    await settle(client, id, "left_out", reason);
    return `The person does not receive it any more: ${reason}`;
  }
  await settle(client, id, "sending");
  return { ...person, placeUrl: await placeLinkOf(client, { userId, eventKey, purpose }) };
}

interface Claimed {
  delivery: CampaignDeliveryDetail;
  person: Person;
}

async function takeTurn(recipient: Recipient): Promise<Claimed> {
  const { campaignId, deliveryId, isEditionClosed } = recipient;
  if (isEditionClosed) return stopForEveryone(recipient, "edition_closed");
  const delivery = await findDelivery(pool, { id: campaignId, deliveryId }, null);
  if (delivery.problems.some(({ reason }) => HIDDEN.includes(reason)))
    return stopForEveryone(recipient, "not_public");
  const person = await withTransaction((client) => claim(client, recipient, delivery));
  if (typeof person === "string") throw new SupersededDispatchError(person);
  return { delivery, person };
}

/** Returns the id the mail service gave to the message, or null when it reports nothing about it. */
async function contactRelay(
  { userId, messageKey }: Recipient,
  { delivery, person }: Claimed,
): Promise<string | null> {
  // H51: only promotional email can be unsubscribed from.
  const isPromotional = campaignEmailPurpose(delivery.audience ?? null) === "promotional";
  const { subject, html, text } = emailFor(delivery, person.language, {
    placeUrl: person.placeUrl,
    ...(isPromotional && { unsubscribeUrl: unsubscribePageUrl(signUnsubscribeToken(userId)) }),
  });
  return sendRenderedEmail(
    {
      ...{ to: person.email, subject, html, text },
      ...(isPromotional && { headers: promotionalMailHeaders(userId) }),
      trackingKey: messageKey ?? undefined,
    },
    CAMPAIGN_EMAIL_TEMPLATE,
  );
}

/** After the relay answered, or did not: a closed edition or a removed account does not hide it. */
const record = (work: (client: PoolClient) => Promise<unknown>) =>
  withTransaction((client) => withClosedEditionWrites(client, () => work(client)));

/** Removing the account clears the id, so one that arrives later is not saved (H54). */
const accept = (client: PoolClient, id: string, messageId: string | null) =>
  client.query(
    `UPDATE campaign_send_recipients
        SET status = 'accepted', provider_message_id = CASE WHEN user_id IS NOT NULL THEN $2 END
      WHERE id = $1 AND status IN ('waiting', 'sending', 'unconfirmed')`,
    [id, messageId],
  );

/** Another attempt will follow, unless the send was stopped or the account removed meanwhile. */
async function backToWaiting(client: PoolClient, { id, sendId }: Recipient): Promise<void> {
  const { rows } = await client.query<{ stopped: boolean }>(
    "SELECT stopped_at IS NOT NULL AS stopped FROM campaign_sends WHERE id = $1 FOR SHARE",
    [sendId],
  );
  await client.query(
    `UPDATE campaign_send_recipients
        SET reason = CASE WHEN $2 THEN 'stopped' WHEN user_id IS NULL THEN 'account_closed' END,
            status = CASE WHEN $2 OR user_id IS NULL THEN 'left_out' ELSE 'waiting' END
      WHERE id = $1 AND status = 'sending'`,
    [id, rows[0]?.stopped ?? true],
  );
}

/**
 * An attempt that broke before its claim knows nothing of an earlier one that was sending, so it
 * must not say that nobody got the message.
 */
const giveUpUnclaimed = (client: PoolClient, { id }: Recipient) =>
  client.query(
    `UPDATE campaign_send_recipients
        SET status = CASE WHEN status = 'sending' THEN 'unconfirmed' ELSE 'failed' END
      WHERE id = $1 AND status IN ('waiting', 'sending')`,
    [id],
  );

async function recordFailure(
  client: PoolClient,
  recipient: Recipient,
  { hasClaimed, isFinal }: { hasClaimed: boolean; isFinal: boolean },
): Promise<void> {
  if (hasClaimed && isFinal) await settle(client, recipient.id, "failed");
  else if (hasClaimed) await backToWaiting(client, recipient);
  else if (isFinal) await giveUpUnclaimed(client, recipient);
}

async function sendCampaignEmail(
  userId: number,
  payload: EmailPayload,
  { isLast }: { isLast: boolean },
): Promise<void> {
  const recipient = await findRecipient(userId, payload.vars?.sendId);
  const context = { ...getRequestContext(), edition: recipient.eventKey };
  await runWithRequestContext(context, async () => {
    let hasClaimed = false;
    let messageId: string | null;
    try {
      const claimed = await takeTurn(recipient);
      hasClaimed = true;
      messageId = await contactRelay(recipient, claimed);
    } catch (error) {
      if (error instanceof SupersededDispatchError) throw error;
      if (error instanceof UnconfirmedDispatchError) {
        await record((client) => settle(client, recipient.id, "unconfirmed"));
        throw new PermanentDispatchError(error.message);
      }
      const isFinal = isLast || error instanceof PermanentDispatchError;
      await record((client) => recordFailure(client, recipient, { hasClaimed, isFinal }));
      throw error;
    }
    await record((client) => accept(client, recipient.id, messageId));
  });
}

registerEmailSender(CAMPAIGN_EMAIL_TEMPLATE, sendCampaignEmail);
