import type { AuditActionOf } from "@hackos/shared/audit-events";
import type { CampaignPublication, CampaignPublicationPage } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../runtime/errors.js";
import { assertSeen, channelsFor, findDelivery, lockDeliveryToSend } from "./deliveries.js";
import { assertNotGoingOut } from "./delivery-errors.js";
import { deliveryNotSocial } from "./delivery-posts.js";
import { readLastPublication, readPublication, readPublications } from "./publication-state.js";
import type {
  DeliveryParams,
  DeliveryScheduleInput,
  PublicationListQuery,
  PublicationParams,
  PublishDeliveryInput,
  ResolvePublicationInput,
} from "./schemas.js";
import { getCampaign, lockActiveCampaign } from "./service.js";
import { configuredProvider } from "./social/channels.js";

/** `null` is as soon as possible, which nobody can be late for. */
function assertStillToCome(schedule: DeliveryScheduleInput | null): void {
  if (schedule && Date.parse(schedule.at) <= Date.now()) {
    throw new BadRequestError("The schedule is in the past", {
      code: ERROR_REASONS.CAMPAIGN_SCHEDULE_PAST,
    });
  }
}

const auditedSchedule = ({ schedule, revision }: CampaignPublication) => ({ revision, schedule });

/**
 * The only way for a post to start, now or later. It does not call the provider: the worker does,
 * so publishing at once and at a time are the same path.
 */
export async function publishDelivery(
  actorId: number,
  params: DeliveryParams,
  { revision, schedule }: PublishDeliveryInput,
): Promise<CampaignPublication> {
  assertStillToCome(schedule);
  const { id: campaignId, deliveryId } = params;
  await getCampaign(actorId, campaignId);
  configuredProvider();
  const channels = await channelsFor(params);
  return withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    const delivery = await findDelivery(client, params, channels);
    if (delivery.kind !== "social") throw deliveryNotSocial();
    assertNotGoingOut(delivery);
    assertSeen(await lockDeliveryToSend(client, deliveryId, channels), revision);
    await client.query(
      `INSERT INTO campaign_publications
         (delivery_id, revision, publish_at, time_zone, due_at, created_by)
       VALUES ($1, $2, COALESCE($3::timestamptz, now()), $4, COALESCE($3::timestamptz, now()), $5)`,
      [deliveryId, revision, schedule?.at ?? null, schedule?.timeZone ?? null, actorId],
    );
    const publication = (await readLastPublication(client, deliveryId)) as CampaignPublication;
    await audit(client, {
      actorId,
      entityType: "campaign_delivery",
      entityId: deliveryId,
      action: "publication_requested",
      after: { campaignId, publicationId: publication.id, ...auditedSchedule(publication) },
    });
    return publication;
  });
}

export async function listPublications(
  actorId: number,
  params: DeliveryParams,
  page: PublicationListQuery,
): Promise<CampaignPublicationPage> {
  await getCampaign(actorId, params.id);
  await findDelivery(pool, params, null);
  const { rows } = await pool.query<{ total: number }>(
    "SELECT count(*)::int AS total FROM campaign_publications WHERE delivery_id = $1",
    [params.deliveryId],
  );
  const items = await readPublications(pool, params.deliveryId, page);
  return { items, total: rows[0]?.total ?? 0 };
}

/**
 * Runs one change of a person with the campaign locked, like the worker right before it sends.
 * `change` returns what to audit, or null when there is nothing to change.
 */
async function changePublication(
  actorId: number,
  { id: campaignId, deliveryId, publicationId }: PublicationParams,
  change: (
    client: PoolClient,
    before: CampaignPublication,
  ) => Promise<{
    action: AuditActionOf<"campaign_delivery">;
    after?: Record<string, unknown>;
  } | null>,
): Promise<CampaignPublication> {
  return withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    await findDelivery(client, { id: campaignId, deliveryId }, null);
    // A worker that learns how a post ended does not lock the campaign, only this row.
    await client.query("SELECT 1 FROM campaign_publications WHERE id = $1 FOR UPDATE", [
      publicationId,
    ]);
    const params = { deliveryId, publicationId };
    const before = await readPublication(client, params);
    if (!before) {
      throw new NotFoundError("Publication not found", {
        code: ERROR_REASONS.CAMPAIGN_PUBLICATION_NOT_FOUND,
      });
    }
    const done = await change(client, before);
    if (!done) return before;
    await audit(client, {
      actorId,
      entityType: "campaign_delivery",
      entityId: deliveryId,
      action: done.action,
      after: { campaignId, publicationId, ...done.after },
    });
    return (await readPublication(client, params)) as CampaignPublication;
  });
}

function assertScheduled({ status }: CampaignPublication): void {
  if (status !== "scheduled") {
    throw new ConflictError("The publication is not scheduled any more", {
      code: ERROR_REASONS.CAMPAIGN_PUBLICATION_NOT_SCHEDULED,
      status,
    });
  }
}

/**
 * Nothing of it was sent, so it starts from scratch: another key, and its files uploaded again,
 * because the provider throws away the ones nobody uses. Whoever moves it answers for it.
 */
export async function reschedulePublication(
  actorId: number,
  params: PublicationParams,
  schedule: DeliveryScheduleInput | null,
): Promise<CampaignPublication> {
  assertStillToCome(schedule);
  await getCampaign(actorId, params.id);
  configuredProvider();
  return changePublication(actorId, params, async (client, before) => {
    assertScheduled(before);
    await client.query(
      `UPDATE campaign_publications
          SET publish_at = COALESCE($2::timestamptz, now()), time_zone = $3,
              due_at = COALESCE($2::timestamptz, now()), lease_token = NULL, error = NULL,
              content = NULL, attempt_key = gen_random_uuid(), created_by = $4
        WHERE id = $1`,
      [before.id, schedule?.at ?? null, schedule?.timeZone ?? null, actorId],
    );
    return { action: "publication_rescheduled", after: { schedule } };
  });
}

/** Repeating it returns the publication without a second audit entry. */
export async function cancelPublication(
  actorId: number,
  params: PublicationParams,
): Promise<CampaignPublication> {
  return changePublication(actorId, params, async (client, before) => {
    if (before.status === "canceled") return null;
    assertScheduled(before);
    await client.query(
      `UPDATE campaign_publications
          SET status = 'canceled', finished_at = now(), due_at = NULL, lease_token = NULL,
              error = NULL
        WHERE id = $1`,
      [before.id],
    );
    return { action: "publication_canceled" };
  });
}

function assertRiskAccepted(
  { risk }: CampaignPublication,
  resolution: ResolvePublicationInput,
): void {
  if (resolution.outcome === "published" || resolution.acceptedRisk === risk) return;
  throw new ConflictError("The post may still be published", {
    code: ERROR_REASONS.CAMPAIGN_PUBLICATION_RISK,
    risk,
  });
}

/** Someone has looked at the network. Saying that it is not there lets it be published again. */
export async function resolvePublication(
  actorId: number,
  params: PublicationParams,
  resolution: ResolvePublicationInput,
): Promise<CampaignPublication> {
  return changePublication(actorId, params, async (client, before) => {
    if (before.status !== "unknown") {
      throw new ConflictError("The publication is not in doubt", {
        code: ERROR_REASONS.CAMPAIGN_PUBLICATION_NOT_IN_DOUBT,
        status: before.status,
      });
    }
    assertRiskAccepted(before, resolution);
    const isPublished = resolution.outcome === "published";
    await client.query(
      `UPDATE campaign_publications
          SET status = $2, url = COALESCE($3, url), error = $4, finished_at = now(),
              due_at = NULL, lease_token = NULL, is_declared = true
        WHERE id = $1`,
      [
        before.id,
        isPublished ? "published" : "failed",
        isPublished ? (resolution.url ?? null) : null,
        isPublished ? null : ERROR_REASONS.CAMPAIGN_PUBLICATION_DECLARED_FAILED,
      ],
    );
    return {
      action: "publication_resolved",
      after: { outcome: resolution.outcome, ...(!isPublished && { acceptedRisk: before.risk }) },
    };
  });
}
