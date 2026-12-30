import { campaignEmailPurpose } from "@hackos/shared/campaign-audience";
import type { CampaignAsset } from "@hackos/shared/campaigns";
import { pool } from "../../db/pool.js";
import { getObjectIfPresent } from "../../lib/storage.js";
import { AppError, NotFoundError } from "../../runtime/errors.js";
import { getRequestContext, runWithRequestContext } from "../../runtime/request-context.js";
import { sendRenderedEmail } from "../notifications/channels/email.js";
import type { MailMessage } from "../notifications/channels/email-types.js";
import { EMAIL_TEST_CATEGORY, registerEmailSender } from "../notifications/email-senders.js";
import { SupersededDispatchError } from "../notifications/errors.js";
import { type EmailPayload, normalizeLanguage } from "../notifications/templates.js";
import { findAsset } from "./assets.js";
import { readScope } from "./audience.js";
import { findDelivery } from "./deliveries.js";
import { emailImageName } from "./email-images.js";
import { testEmail, testImageCid } from "./email-test-message.js";
import { findTestReader } from "./email-test-readers.js";
import { samplePlaceLink } from "./place-link.js";
import { assertEditionOpen } from "./renders.js";

/** The outbox row says only which delivery and language, never what they say or to which address. */
export const CAMPAIGN_TEST_TEMPLATE = EMAIL_TEST_CATEGORY;

export const campaignTestPayload = (deliveryId: number, language: string): EmailPayload => ({
  template: CAMPAIGN_TEST_TEMPLATE,
  language,
  vars: { deliveryId },
});

type Attachment = NonNullable<MailMessage["attachments"]>[number];

async function attach(campaignId: number, asset: CampaignAsset): Promise<Attachment> {
  const { storageKey } = await findAsset(pool, { id: campaignId, assetId: asset.id });
  const object = await getObjectIfPresent(storageKey);
  if (!object?.Body) throw new NotFoundError("The file of an image is gone");
  return {
    filename: emailImageName(asset),
    content: Buffer.from(await object.Body.transformToByteArray()),
    cid: testImageCid(asset.id),
    contentType: asset.mimeType,
  };
}

/** Everything is asked again: it may have been queued before a result was hidden (H18, H60). */
async function messageFor(
  userId: number,
  { campaignId, deliveryId }: { campaignId: number; deliveryId: number },
  payload: EmailPayload,
): Promise<Omit<MailMessage, "from">> {
  await assertEditionOpen(pool);
  const reader = await findTestReader(pool, userId);
  const delivery = await findDelivery(pool, { id: campaignId, deliveryId }, null);
  const { eventKey } = await readScope(pool, campaignId);
  const purpose = campaignEmailPurpose(delivery.audience ?? null);
  const placeUrl = await samplePlaceLink(pool, eventKey, purpose);
  const { images, ...email } = testEmail(delivery, normalizeLanguage(payload.language), placeUrl);
  const attachments: Attachment[] = [];
  for (const image of images) attachments.push(await attach(campaignId, image));
  return { ...email, to: reader.email, attachments };
}

async function campaignOf(deliveryId: unknown) {
  const { rows } = await pool.query<{ eventKey: string; campaignId: number; deliveryId: number }>(
    // Of any edition: the dispatcher works for all of them.
    `SELECT d.event_key AS "eventKey", d.campaign_id AS "campaignId", d.id AS "deliveryId"
       FROM campaign_deliveries d JOIN campaigns c ON c.id = d.campaign_id
      WHERE d.id = $1 AND c.status = 'active'`,
    [deliveryId],
  );
  if (!rows[0]) throw new SupersededDispatchError("The campaign is archived or gone");
  return rows[0];
}

/**
 * Runs with no transaction open, like any contact with a provider: it reads from storage too. A
 * refusal ends the row for good; only a failure of storage or of the relay is tried again.
 */
async function sendCampaignTest(userId: number, payload: EmailPayload): Promise<void> {
  const found = await campaignOf(payload.vars?.deliveryId);
  const context = { ...getRequestContext(), edition: found.eventKey };
  const message = await runWithRequestContext(context, () =>
    messageFor(userId, found, payload),
  ).catch((err: unknown) => {
    if (!(err instanceof AppError) || err.statusCode >= 500) throw err;
    throw new SupersededDispatchError(`The test cannot go out: ${err.message}`);
  });
  await sendRenderedEmail(message, payload.template);
}

registerEmailSender(CAMPAIGN_TEST_TEMPLATE, sendCampaignTest);
