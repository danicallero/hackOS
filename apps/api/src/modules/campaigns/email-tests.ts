import type { CampaignEmailTest } from "@hackos/shared/campaigns";
import { withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { consumeRateLimit } from "../../lib/rate-limit.js";
import { TooManyRequestsError } from "../../runtime/errors.js";
import { EMAIL_TEST_CATEGORY } from "../notifications/email-senders.js";
import { notifyMany } from "../notifications/service.js";
import { findDelivery } from "./deliveries.js";
import { testEmail } from "./email-test-message.js";
import { findTestReaders } from "./email-test-readers.js";
import { campaignTestPayload } from "./email-test-sender.js";
import { assertEditionOpen } from "./renders.js";
import type { DeliveryParams, EmailTestInput } from "./schemas.js";
import { lockActiveCampaign } from "./service.js";

const PER_CAMPAIGN = { windowSeconds: 3600, max: 30 };

/** Only of tests that would go out, so nobody uses up the ones of a campaign they cannot reach. */
async function assertCampaignLimit(campaignId: number): Promise<void> {
  const { allowed, retryAfterSeconds } = await consumeRateLimit(
    "campaign-email-test-campaign",
    String(campaignId),
    PER_CAMPAIGN,
  );
  if (!allowed) {
    throw new TooManyRequestsError("Too many tests of this campaign", retryAfterSeconds);
  }
}

/**
 * #1420: queues the email as it is for a few people of the team. It writes nothing in the
 * delivery, so a test cannot be taken for a send or change what was approved.
 */
export async function requestEmailTest(
  actorId: number,
  params: DeliveryParams,
  { to, languages }: EmailTestInput,
): Promise<CampaignEmailTest> {
  return withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, params.id);
    await assertEditionOpen(client);
    const delivery = await findDelivery(client, params, null);
    for (const language of languages) testEmail(delivery, language);
    const readers = await findTestReaders(client, actorId, to);
    await assertCampaignLimit(params.id);
    const queued = await notifyMany(
      client,
      readers.flatMap(({ id: userId }) =>
        languages.map((language) => ({
          userId,
          actorId,
          category: EMAIL_TEST_CATEGORY,
          channels: ["email" as const],
          payload: campaignTestPayload(delivery.id, language),
        })),
      ),
    );
    const { revision } = delivery;
    const messages = queued.flat().length;
    await audit(client, {
      actorId,
      entityType: "campaign_delivery",
      entityId: delivery.id,
      action: "test_requested",
      after: { campaignId: params.id, revision, recipients: readers.length, queued: messages },
    });
    return { revision, messages };
  });
}
