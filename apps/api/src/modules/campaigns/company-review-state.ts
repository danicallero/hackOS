import type { CampaignAuthor, CampaignCompanyReview } from "@hackos/shared/campaigns";
import type { PoolClient } from "pg";
import type { Queryable } from "../../db/pool.js";
import { liveUserSql, sameFixtureSideSql } from "../../lib/sql-predicates.js";
import { notifyMany } from "../notifications/service.js";

interface ReviewRow {
  enterprise_id: number;
  name: string;
  status: CampaignCompanyReview["status"];
  comment: string | null;
  requested_at: Date;
  decided_at: Date | null;
  decider: CampaignAuthor | null;
}

/** #2207: the companies whose approval a post needs, in the order they were asked. */
export async function readCompanyReviews(
  db: Queryable,
  deliveryId: number,
): Promise<CampaignCompanyReview[]> {
  const { rows } = await db.query<ReviewRow>(
    `SELECT r.enterprise_id, e.name, r.status, r.comment, r.requested_at, r.decided_at,
            CASE WHEN u.id IS NOT NULL
              THEN jsonb_build_object('name', u.name, 'surname', u.surname) END AS decider
       FROM campaign_company_reviews r
       JOIN enterprises e ON e.id = r.enterprise_id
       LEFT JOIN users u ON u.id = r.decided_by
      WHERE r.delivery_id = $1 ORDER BY r.requested_at, r.enterprise_id`,
    [deliveryId],
  );
  return rows.map((row) => ({
    enterpriseId: row.enterprise_id,
    name: row.name,
    status: row.status,
    comment: row.comment,
    requestedAt: row.requested_at.toISOString(),
    decidedAt: row.decided_at?.toISOString() ?? null,
    decidedBy: row.decider,
  }));
}

/** Tells the representatives there is a post to look at. Returns how many there are. */
export async function askRepresentatives(
  client: PoolClient,
  { deliveryId, enterpriseId, actorId }: Record<"deliveryId" | "enterpriseId" | "actorId", number>,
): Promise<number> {
  const { rows } = await client.query<{ userId: number; companyName: string }>(
    `SELECT u.id AS "userId", e.name AS "companyName"
       FROM sponsors s
       JOIN enterprises e ON e.id = s.enterprise_id
       JOIN users u ON u.id = s.user_id
       JOIN users actor ON actor.id = $2
      WHERE e.id = $1 AND e.event_key = current_edition()
        AND ${liveUserSql("u")} AND ${sameFixtureSideSql("u", "actor")}
      ORDER BY u.id`,
    [enterpriseId, actorId],
  );
  await notifyMany(
    client,
    rows.map(({ userId, companyName }) => ({
      userId,
      actorId,
      category: "campaigns",
      payload: {
        ...{ template: "campaign.reviewRequested", vars: { companyName } },
        ...{ kind: "post_review_requested", enterpriseId, deliveryId },
      },
    })),
  );
  return rows.length;
}

/** What a company answered was about the content it saw, so another content asks it again. */
export async function askAgain(
  client: PoolClient,
  deliveryId: number,
  actorId: number,
): Promise<void> {
  const { rows } = await client.query<{ enterprise_id: number }>(
    `UPDATE campaign_company_reviews
        SET status = 'pending', comment = NULL, decided_by = NULL, decided_at = NULL,
            requested_by = $2, requested_at = now()
      WHERE delivery_id = $1 AND status <> 'pending' RETURNING enterprise_id`,
    [deliveryId, actorId],
  );
  for (const { enterprise_id: enterpriseId } of rows) {
    await askRepresentatives(client, { deliveryId, enterpriseId, actorId });
  }
}
