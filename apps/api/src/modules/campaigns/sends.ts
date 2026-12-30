import { type CampaignEmailPurpose, campaignEmailPurpose } from "@hackos/shared/campaign-audience";
import type { CampaignRecipientPage, CampaignSend } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { PROMOTIONAL_CATEGORY } from "@hackos/shared/notification-channels";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { type AuthorizationContext, createAuthorizationContext } from "../../lib/capabilities.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";
import { notifyMany } from "../notifications/service.js";
import {
  campaignAudienceRecipients,
  countExactAudience,
  type ExactAudience,
  leftOutNow,
  listAudienceRecipients,
  readScope,
} from "./audience.js";
import { assertCanUseEditions, editionsRead, readEditions } from "./audience-editions.js";
import { assertSeen, findDelivery, lockDeliveryToSend } from "./deliveries.js";
import { deliveryAlreadySent, deliveryNotEmail, deliveryNotReady } from "./delivery-errors.js";
import { assertEditionOpen } from "./renders.js";
import type { DeliveryParams, RecipientListQuery, SendDeliveryInput } from "./schemas.js";
import { campaignEmailPayload } from "./send-sender.js";
import { readSend, stopSends } from "./send-state.js";
import { getCampaign, lockActiveCampaign } from "./service.js";

const total = (leftOut: ExactAudience["leftOut"]) =>
  Object.values(leftOut).reduce((sum, people) => sum + people, 0);

export function assertConfirmed(recipients: number, isExpected: boolean): void {
  if (isExpected) return;
  throw new ConflictError("The number of recipients is not the confirmed one", {
    code: ERROR_REASONS.CAMPAIGN_SEND_RECIPIENTS_CHANGED,
    recipients,
  });
}

/** H53: who saw the names, once per page they opened. */
export async function listRecipients(
  auth: AuthorizationContext,
  actorId: number,
  params: DeliveryParams,
  { limit, offset }: RecipientListQuery,
): Promise<CampaignRecipientPage> {
  await getCampaign(actorId, params.id);
  await assertEditionOpen(pool);
  const { kind, audience, send } = await findDelivery(pool, params, null);
  if (kind !== "email") throw deliveryNotEmail();
  // Whoever the filters find today is not who a send that started reached.
  if (send) throw deliveryAlreadySent();
  if (!audience) throw deliveryNotReady([{ assetId: null, reason: "audience_missing" }]);
  const scope = await readScope(pool, params.id);
  await assertCanUseEditions(auth, scope, audience);
  const { recipients, leftOut } = await countExactAudience(pool, params.id, audience);
  const items = await listAudienceRecipients(pool, params.id, audience, { limit, offset });
  await audit(pool, {
    actorId,
    entityType: "campaign_delivery",
    entityId: params.deliveryId,
    action: "recipients_viewed",
    after: { campaignId: params.id, offset, shown: items.length, recipients },
  });
  const editions = await readEditions(pool, editionsRead(audience.include, scope.eventKey));
  return { items, total: recipients, leftOut, editions };
}

/** Only people who can still receive it, whose accounts stay as they are until the commit. */
async function freezeBatch(
  client: PoolClient,
  {
    sendId,
    synthetic,
    purpose,
  }: { sendId: number; synthetic: boolean; purpose: CampaignEmailPurpose },
  userIds: number[],
  leftOut: ExactAudience["leftOut"],
): Promise<number> {
  await client.query("SELECT 1 FROM users WHERE id = ANY($1::int[]) ORDER BY id FOR SHARE", [
    userIds,
  ]);
  const gone = await leftOutNow(client, userIds, synthetic, purpose);
  for (const reason of gone.values()) leftOut[reason] += 1;
  const going = userIds.filter((id) => !gone.has(id));
  await client.query(
    `INSERT INTO campaign_send_recipients (send_id, user_id)
     SELECT $1, person.id FROM unnest($2::int[]) AS person(id)`,
    [sendId, going],
  );
  const payload = campaignEmailPayload(sendId);
  await notifyMany(
    client,
    going.map((userId) => ({
      userId,
      category: PROMOTIONAL_CATEGORY,
      channels: ["email"],
      payload,
      fixtureMarker: synthetic,
      // `leftOutNow` has just asked for the consent that this email needs.
      ignoresPreferences: true,
    })),
  );
  return going.length;
}

/**
 * The only way to start a send, by hand or by a schedule, in the caller's transaction and in the
 * delivery's edition. It freezes who receives the email and queues one message for each of them;
 * all of it is saved or none. `accepts` says whether that many people is what whoever starts it
 * expects, and `source` is `system` when nobody is there.
 */
export async function startSend(
  client: PoolClient,
  deliveryId: number,
  {
    actorId,
    revision,
    accepts,
    source,
  }: {
    actorId: number | null;
    revision: number;
    accepts: (recipients: number) => boolean;
    source?: "system";
  },
): Promise<void> {
  const delivery = await lockDeliveryToSend(client, deliveryId);
  const { campaignId, audience } = delivery;
  assertSeen(delivery, revision);
  // `lockDeliveryToSend` refuses an email without one.
  if (!audience) throw deliveryNotEmail();
  const scope = await readScope(client, campaignId);
  await assertCanUseEditions(createAuthorizationContext(actorId, client), scope, audience);
  const { leftOut } = await countExactAudience(client, campaignId, audience);
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO campaign_sends (delivery_id, revision, left_out, created_by)
     VALUES ($1, $2, '{}', $3) RETURNING id`,
    [deliveryId, revision, actorId],
  );
  const { id: sendId } = rows[0] as { id: number };
  const purpose = campaignEmailPurpose(audience);
  const batchOf = { sendId, synthetic: scope.synthetic, purpose };
  let frozen = 0;
  for await (const batch of campaignAudienceRecipients(client, campaignId, audience)) {
    const userIds = batch.map(({ userId }) => userId);
    frozen += await freezeBatch(client, batchOf, userIds, leftOut);
  }
  assertConfirmed(frozen, accepts(frozen));
  await client.query("UPDATE campaign_sends SET left_out = $2::jsonb WHERE id = $1", [
    sendId,
    JSON.stringify(leftOut),
  ]);
  await audit(client, {
    ...{ actorId, source },
    entityType: "campaign_delivery",
    entityId: deliveryId,
    action: "send_started",
    after: {
      campaignId,
      revision,
      ...(purpose === "event" && { withoutConsent: true }),
      recipients: frozen,
      leftOut: total(leftOut),
    },
  });
}

async function findSend(
  { deliveryId }: DeliveryParams,
  client?: PoolClient,
): Promise<CampaignSend> {
  const send = await readSend(client ?? pool, deliveryId);
  if (!send) {
    throw new NotFoundError("The delivery was never sent", {
      code: ERROR_REASONS.CAMPAIGN_SEND_NOT_FOUND,
    });
  }
  return send;
}

export async function sendDelivery(
  actorId: number,
  params: DeliveryParams,
  { revision, recipients }: SendDeliveryInput,
): Promise<CampaignSend> {
  return withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, params.id);
    const { kind } = await findDelivery(client, params, null);
    if (kind !== "email") throw deliveryNotEmail();
    const accepts = (reached: number) => reached === recipients;
    await startSend(client, params.deliveryId, { actorId, revision, accepts });
    return findSend(params, client);
  });
}

export async function getSend(actorId: number, params: DeliveryParams): Promise<CampaignSend> {
  await getCampaign(actorId, params.id);
  await findDelivery(pool, params, null);
  return findSend(params);
}

/** Repeating it, or stopping a send with nobody waiting, returns it without a second audit entry. */
export async function stopSend(actorId: number, params: DeliveryParams): Promise<CampaignSend> {
  await getSend(actorId, params);
  return withTransaction(async (client) => {
    const { id: campaignId, deliveryId } = params;
    await stopSends(client, { campaignId, deliveryId }, { actorId, reason: "requested" });
    return findSend(params, client);
  });
}
