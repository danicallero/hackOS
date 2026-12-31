import type {
  CampaignAsset,
  CampaignDeliveryDetail,
  CompanyPostReview,
  CompanyPostReviewList,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { PoolClient } from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { broadcast } from "../../lib/sse.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../runtime/errors.js";
import { notify } from "../notifications/service.js";
import { ownsEnterprise } from "../sponsor-access/access.js";
import { findAsset, type StoredAsset } from "./assets.js";
import { showsHiddenCompany } from "./companies.js";
import { askRepresentatives } from "./company-review-state.js";
import { assertNotCanceled, assertSeen, changeDelivery, findDelivery } from "./deliveries.js";
import { assertNotGoingOut, deliveryNotReady } from "./delivery-errors.js";
import { deliveryNotSocial } from "./delivery-posts.js";
import { unpublishedFactsOf } from "./renders.js";
import type {
  CompanyPostFileParams,
  CompanyPostParams,
  CompanyReviewParams,
  DecideCompanyReviewInput,
  DeliveryParams,
} from "./schemas.js";
import { assertNotTemplate, findCampaign } from "./service.js";

const tellPortals = () => broadcast(SSE_TOPICS.SPONSORS, EVENTS.DOMAIN_CHANGED, {});

const reviewNotFound = () =>
  new NotFoundError("Nobody asks this company about that post", {
    code: ERROR_REASONS.CAMPAIGN_REVIEW_NOT_FOUND,
  });

/**
 * H18, H45, H60: the representatives are not staff, so a file whose names, results or other
 * companies are not public never reaches them. Their own company can be hidden: it is its reveal.
 */
async function assertCompanyMaySee(
  db: Queryable,
  asset: CampaignAsset,
  enterpriseId: number,
): Promise<void> {
  const facts = await unpublishedFactsOf(db, asset);
  const refuse = (code: string) =>
    new ConflictError("The file shows something that is not public", { code, assetId: asset.id });
  if (facts.includes("member-names")) throw refuse(ERROR_REASONS.CAMPAIGN_NAME_NOT_PUBLIC);
  if (facts.length > 0) throw refuse(ERROR_REASONS.CAMPAIGN_RESULT_NOT_PUBLIC);
  if (await showsHiddenCompany(db, asset, enterpriseId)) {
    throw refuse(ERROR_REASONS.CAMPAIGN_COMPANY_NOT_PUBLIC);
  }
}

/** Repeating it returns the delivery without asking twice. */
export async function requestCompanyReview(
  actorId: number,
  params: DeliveryParams,
  enterpriseId: number,
): Promise<CampaignDeliveryDetail> {
  const delivery = await changeDelivery(actorId, params, async (client, before) => {
    if (before.kind !== "social") throw deliveryNotSocial();
    assertNotCanceled(before);
    assertNotTemplate(await findCampaign(client, actorId, params.id));
    if (before.companyReviews?.some((review) => review.enterpriseId === enterpriseId)) return null;
    const unfinished = before.problems.filter(
      ({ reason }) => reason === "empty" || reason === "channel_not_chosen",
    );
    if (!before.post || unfinished.length > 0) throw deliveryNotReady(unfinished);
    const { rowCount } = await client.query(
      "SELECT 1 FROM enterprises WHERE id = $1 AND event_key = current_edition()",
      [enterpriseId],
    );
    if (!rowCount) throw new NotFoundError("Company not found", { enterpriseId });
    for (const { asset } of before.items) await assertCompanyMaySee(client, asset, enterpriseId);
    await client.query(
      `INSERT INTO campaign_company_reviews (delivery_id, enterprise_id, requested_by)
       VALUES ($1, $2, $3)`,
      [before.id, enterpriseId, actorId],
    );
    const asked = await askRepresentatives(client, {
      ...{ deliveryId: before.id, enterpriseId, actorId },
    });
    if (asked === 0) {
      throw new ConflictError("The company has no representatives", {
        code: ERROR_REASONS.CAMPAIGN_REVIEW_NO_REPRESENTATIVES,
      });
    }
    return { action: "company_review_requested", about: { enterpriseId } };
  });
  await tellPortals();
  return delivery;
}

/** The post no longer needs that company. Repeating it changes nothing. */
export async function withdrawCompanyReview(
  actorId: number,
  { enterpriseId, ...params }: CompanyReviewParams,
): Promise<CampaignDeliveryDetail> {
  const delivery = await changeDelivery(actorId, params, async (client, before) => {
    assertNotCanceled(before);
    const { rowCount } = await client.query(
      "DELETE FROM campaign_company_reviews WHERE delivery_id = $1 AND enterprise_id = $2",
      [before.id, enterpriseId],
    );
    return rowCount ? { action: "company_review_withdrawn", about: { enterpriseId } } : null;
  });
  await tellPortals();
  return delivery;
}

/** A canceled post, or one of an archived campaign, is not going out: nobody has to see it. */
const FROM_REVIEWS = `FROM campaign_company_reviews r
  JOIN campaign_deliveries d ON d.id = r.delivery_id
  JOIN campaigns c ON c.id = d.campaign_id
 WHERE r.enterprise_id = $1 AND d.event_key = current_edition()
   AND d.status <> 'canceled' AND c.status = 'active'`;

function asCompanySees(
  { id, revision, plannedOn, post, items, companyReviews = [] }: CampaignDeliveryDetail,
  enterpriseId: number,
): CompanyPostReview[] {
  const review = companyReviews.find((one) => one.enterpriseId === enterpriseId);
  if (!review || !post) return [];
  const { enterpriseId: _, name: __, ...answer } = review;
  const files = items.map(({ asset, altText = null }) => ({
    ...{ id: asset.id, kind: asset.kind, width: asset.width, height: asset.height },
    ...{ fileName: asset.fileName, altText },
  }));
  return [{ ...answer, deliveryId: id, revision, plannedOn, post, files }];
}

export async function listCompanyPostReviews(
  actorId: number,
  enterpriseId: number,
): Promise<CompanyPostReviewList> {
  const { rows } = await pool.query<{ id: number; campaign_id: number }>(
    `SELECT d.id, d.campaign_id ${FROM_REVIEWS} ORDER BY r.requested_at DESC, d.id DESC`,
    [enterpriseId],
  );
  const items: CompanyPostReview[] = [];
  for (const { id: deliveryId, campaign_id: id } of rows) {
    items.push(...asCompanySees(await findDelivery(pool, { id, deliveryId }, null), enterpriseId));
  }
  return { items, canDecide: await ownsEnterprise(actorId, enterpriseId) };
}

export async function companyPostFile({
  id: enterpriseId,
  deliveryId,
  assetId,
}: CompanyPostFileParams): Promise<StoredAsset> {
  const { rows } = await pool.query<{ campaign_id: number }>(
    `SELECT d.campaign_id ${FROM_REVIEWS} AND d.id = $2 AND EXISTS (
       SELECT 1 FROM campaign_delivery_items i WHERE i.delivery_id = d.id AND i.asset_id = $3)`,
    [enterpriseId, deliveryId, assetId],
  );
  if (!rows[0]) {
    throw new NotFoundError("File not found", { code: ERROR_REASONS.CAMPAIGN_ASSET_NOT_FOUND });
  }
  const file = await findAsset(pool, { id: rows[0].campaign_id, assetId });
  await assertCompanyMaySee(pool, file.asset, enterpriseId);
  return file;
}

/** With the campaign locked, as every change of its deliveries, so an edit cannot cross it. */
async function lockReviewed(
  client: PoolClient,
  { id: enterpriseId, deliveryId }: CompanyPostParams,
): Promise<{ delivery: CampaignDeliveryDetail; requestedBy: number | null; company: string }> {
  await client.query(
    `SELECT 1 FROM campaigns c
      WHERE c.id = (SELECT campaign_id FROM campaign_deliveries WHERE id = $1) FOR UPDATE`,
    [deliveryId],
  );
  const { rows } = await client.query<{
    campaign_id: number;
    requested_by: number | null;
    company: string;
  }>(
    `SELECT d.campaign_id, r.requested_by,
            (SELECT e.name FROM enterprises e WHERE e.id = r.enterprise_id) AS company
     ${FROM_REVIEWS} AND d.id = $2`,
    [enterpriseId, deliveryId],
  );
  const [row] = rows;
  if (!row) throw reviewNotFound();
  const delivery = await findDelivery(client, { id: row.campaign_id, deliveryId }, null);
  return { delivery, requestedBy: row.requested_by, company: row.company };
}

/** Whoever asked is told, if they are still here. */
async function tellWhoAsked(
  client: PoolClient,
  userId: number | null,
  { campaignId, id: deliveryId, name: deliveryName }: CampaignDeliveryDetail,
  { companyName, comment }: { companyName: string; comment: string | null },
): Promise<void> {
  if (userId === null) return;
  const { rowCount } = await client.query(
    "SELECT 1 FROM users WHERE id = $1 AND account_state = 'active'",
    [userId],
  );
  if (!rowCount) return;
  await notify(client, {
    userId,
    category: "campaigns",
    payload: {
      template: comment ? "campaign.reviewChanges" : "campaign.reviewApproved",
      vars: { companyName, deliveryName, ...(comment && { comment }) },
      ...{ kind: "post_review_answered", campaignId, deliveryId },
    },
  });
}

/** #2207: the answer of the company, about exactly the content its representative has seen. */
export async function decideCompanyReview(
  actorId: number,
  params: CompanyPostParams,
  { revision, decision, comment: said }: DecideCompanyReviewInput,
): Promise<CompanyPostReview> {
  const { id: enterpriseId, deliveryId } = params;
  const comment = said ?? null;
  if (!(await ownsEnterprise(actorId, enterpriseId))) {
    throw new ForbiddenError("Only a representative answers for the company", { enterpriseId });
  }
  const decided = await withTransaction(async (client) => {
    const { delivery, requestedBy, company } = await lockReviewed(client, params);
    assertNotGoingOut(delivery);
    assertSeen(delivery, revision);
    const [seen] = asCompanySees(delivery, enterpriseId);
    if (!seen) throw reviewNotFound();
    if (seen.status !== "pending") {
      throw new ConflictError("The company already answered", {
        code: ERROR_REASONS.CAMPAIGN_REVIEW_DECIDED,
      });
    }
    await client.query(
      `UPDATE campaign_company_reviews
          SET status = $3, comment = $4, decided_by = $5, decided_at = now()
        WHERE delivery_id = $1 AND enterprise_id = $2`,
      [deliveryId, enterpriseId, decision, comment, actorId],
    );
    await audit(client, {
      actorId,
      entityType: "campaign_delivery",
      entityId: deliveryId,
      action:
        decision === "approved" ? "company_review_approved" : "company_review_changes_requested",
      after: { campaignId: delivery.campaignId, enterpriseId, revision },
    });
    await tellWhoAsked(client, requestedBy, delivery, { companyName: company, comment });
    const after = await findDelivery(client, { id: delivery.campaignId, deliveryId }, null);
    return asCompanySees(after, enterpriseId)[0] as CompanyPostReview;
  });
  await tellPortals();
  return decided;
}
