import {
  CAMPAIGN_SCHEDULE_MAX_DAYS,
  type CampaignDeliveryDetail,
  type CampaignScheduledSend,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import { withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { createAuthorizationContext } from "../../lib/capabilities.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../runtime/errors.js";
import { countExactAudience, readScope } from "./audience.js";
import { assertCanUseEditions } from "./audience-editions.js";
import { assertCanGoOut, assertSeen, findDelivery, lockDeliveryToSend } from "./deliveries.js";
import { deliveryNotEmail } from "./delivery-errors.js";
import { cancelScheduledSends, readScheduledSend } from "./scheduled-send-state.js";
import type {
  DeliveryParams,
  DeliveryScheduleInput,
  RescheduleSendInput,
  ScheduledSendParams,
  ScheduleSendInput,
} from "./schemas.js";
import { assertConfirmed } from "./sends.js";
import { lockActiveCampaign } from "./service.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Real days, so a change of the clocks does not move the limit. */
function assertAcceptable({ at }: DeliveryScheduleInput): void {
  const wait = Date.parse(at) - Date.now();
  if (wait <= 0) {
    throw new BadRequestError("The schedule is in the past", {
      code: ERROR_REASONS.CAMPAIGN_SCHEDULE_PAST,
    });
  }
  if (wait > CAMPAIGN_SCHEDULE_MAX_DAYS * DAY_MS) {
    throw new BadRequestError("The schedule is too far away", {
      code: ERROR_REASONS.CAMPAIGN_SCHEDULE_TOO_FAR,
      maxDays: CAMPAIGN_SCHEDULE_MAX_DAYS,
    });
  }
}

async function assertReaches(
  client: PoolClient,
  actorId: number,
  { campaignId, audience }: CampaignDeliveryDetail,
  confirmed: number,
): Promise<void> {
  if (!audience) throw deliveryNotEmail();
  const scope = await readScope(client, campaignId);
  await assertCanUseEditions(createAuthorizationContext(actorId, client), scope, audience);
  const { recipients } = await countExactAudience(client, campaignId, audience);
  assertConfirmed(recipients, recipients === confirmed);
}

async function findScheduledSend(
  client: PoolClient,
  params: Pick<ScheduledSendParams, "deliveryId" | "scheduledSendId">,
): Promise<CampaignScheduledSend> {
  const scheduled = await readScheduledSend(client, params);
  if (!scheduled) {
    throw new NotFoundError("Scheduled send not found", {
      code: ERROR_REASONS.CAMPAIGN_SCHEDULED_SEND_NOT_FOUND,
    });
  }
  return scheduled;
}

export async function scheduleSend(
  actorId: number,
  params: DeliveryParams,
  { revision, recipients, schedule }: ScheduleSendInput,
): Promise<CampaignScheduledSend> {
  const { id: campaignId, deliveryId } = params;
  return withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    if ((await findDelivery(client, params, null)).kind !== "email") throw deliveryNotEmail();
    const delivery = await lockDeliveryToSend(client, deliveryId);
    assertSeen(delivery, revision);
    assertAcceptable(schedule);
    await assertReaches(client, actorId, delivery, recipients);
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO campaign_scheduled_sends
         (delivery_id, revision, send_at, time_zone, confirmed_recipients, scheduled_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [deliveryId, revision, schedule.at, schedule.timeZone, recipients, actorId],
    );
    const { id: scheduledSendId } = rows[0] as { id: number };
    const saved = await findScheduledSend(client, { deliveryId, scheduledSendId });
    await audit(client, {
      actorId,
      entityType: "campaign_delivery",
      entityId: deliveryId,
      action: "send_scheduled",
      after: {
        ...{ campaignId, scheduledSendId, revision, recipients },
        schedule: saved.schedule,
      },
    });
    return saved;
  });
}

/** Locks the campaign, which is what the worker does before it starts one. */
async function lockScheduledSend(
  client: PoolClient,
  actorId: number,
  { id, deliveryId, scheduledSendId }: ScheduledSendParams,
) {
  await lockActiveCampaign(client, actorId, id);
  const delivery = await findDelivery(client, { id, deliveryId }, null);
  const scheduled = await findScheduledSend(client, { deliveryId, scheduledSendId });
  return { delivery, scheduled };
}

const notScheduled = ({ status }: CampaignScheduledSend) =>
  new ConflictError("The send is not scheduled any more", {
    code: ERROR_REASONS.CAMPAIGN_SEND_NOT_SCHEDULED,
    status,
  });

/** Whoever moves it confirms the number again and is the one who answers for it from then on. */
export async function rescheduleSend(
  actorId: number,
  params: ScheduledSendParams,
  { recipients, schedule }: RescheduleSendInput,
): Promise<CampaignScheduledSend> {
  const { id: campaignId, deliveryId, scheduledSendId } = params;
  return withTransaction(async (client) => {
    const { delivery, scheduled } = await lockScheduledSend(client, actorId, params);
    if (scheduled.status !== "scheduled") throw notScheduled(scheduled);
    await assertCanGoOut(client, delivery.problems);
    assertAcceptable(schedule);
    await assertReaches(client, actorId, delivery, recipients);
    await client.query(
      `UPDATE campaign_scheduled_sends
          SET send_at = $2, time_zone = $3, confirmed_recipients = $4, scheduled_by = $5
        WHERE id = $1`,
      [scheduledSendId, schedule.at, schedule.timeZone, recipients, actorId],
    );
    const saved = await findScheduledSend(client, params);
    await audit(client, {
      actorId,
      entityType: "campaign_delivery",
      entityId: deliveryId,
      action: "send_rescheduled",
      before: { schedule: scheduled.schedule },
      after: { campaignId, scheduledSendId, recipients, schedule: saved.schedule },
    });
    return saved;
  });
}

/** Repeating it returns the same schedule without a second audit entry. */
export async function cancelScheduledSend(
  actorId: number,
  params: ScheduledSendParams,
): Promise<CampaignScheduledSend> {
  const { id: campaignId, deliveryId } = params;
  return withTransaction(async (client) => {
    const { scheduled } = await lockScheduledSend(client, actorId, params);
    if (scheduled.status === "canceled") return scheduled;
    if (scheduled.status !== "scheduled") throw notScheduled(scheduled);
    await cancelScheduledSends(client, { campaignId, deliveryId }, { actorId, error: null });
    return findScheduledSend(client, params);
  });
}
