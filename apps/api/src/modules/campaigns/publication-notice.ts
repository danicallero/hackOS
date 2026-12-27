import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { PoolClient } from "pg";
import { liveUserSql } from "../../lib/sql-predicates.js";
import { notifyMany } from "../notifications/service.js";
import type { PublicationClaim } from "./publication-state.js";

interface PublicationNotice {
  template: "campaign.postNotPublished" | "campaign.postInDoubt";
  /** Why it was not published. */
  reasonCode?: string;
}

/**
 * Nobody is looking at a post when its time comes, so everyone who can do something about it is
 * told. Review accounts never publish.
 */
export async function tellWhoCanPublish(
  client: PoolClient,
  { id: publicationId, deliveryId }: PublicationClaim,
  { template, reasonCode }: PublicationNotice,
): Promise<void> {
  const { rows } = await client.query<{
    id: number;
    campaignId: number;
    deliveryName: string;
  }>(
    `SELECT u.id, d.campaign_id AS "campaignId", d.name AS "deliveryName"
       FROM campaign_deliveries d CROSS JOIN users u
      WHERE d.id = $1 AND ${liveUserSql("u")} AND NOT u.is_test_account AND EXISTS (
        SELECT 1 FROM user_effective_capabilities e
         WHERE e.user_id = u.id AND e.capability = ANY($2::text[]))
      ORDER BY u.id`,
    [deliveryId, [CAPABILITIES.CAMPAIGNS_SEND, CAPABILITIES.ADMIN_ALL]],
  );
  await notifyMany(
    client,
    rows.map(({ id: userId, campaignId, deliveryName }) => ({
      userId,
      category: "campaigns",
      payload: {
        ...{ template, vars: { deliveryName, ...(reasonCode && { reasonCode }) } },
        ...{
          kind: template === "campaign.postInDoubt" ? "post_in_doubt" : "post_not_published",
          campaignId,
          deliveryId,
          publicationId,
        },
      },
    })),
  );
}
