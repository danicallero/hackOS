import type {
  CampaignNetwork,
  CampaignOutgoing,
  CampaignOutgoingPage,
} from "@hackos/shared/campaigns";
import { pool } from "../../db/pool.js";
import { readEventSettings } from "../../lib/event-info.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { likeTokens, matchesAllTokens } from "../../lib/like.js";
import { readDeliveries } from "./deliveries.js";
import { OUT_AT } from "./delivery-time.js";
import type { OutgoingListQuery } from "./schemas.js";

interface OutgoingRow {
  id: number;
  campaign_id: number;
  campaign_name: string;
  network: CampaignNetwork | null;
  out_at: Date | null;
  total: number;
}

/** #1420: what goes out in every campaign of the edition, to plan it in one place. */
export async function listOutgoing(
  actorId: number,
  { from, to, q, dated, archived, template, kind, limit, offset }: OutgoingListQuery,
): Promise<CampaignOutgoingPage> {
  const { rows } = await pool.query<OutgoingRow>(
    `WITH outgoing AS (
       SELECT d.id, c.id AS campaign_id, c.name AS campaign_name, c.status AS campaign_status,
              d.updated_at, ${OUT_AT} AS out_at,
              d.planned_on::timestamp AT TIME ZONE $9 AS planned_at,
              (SELECT post.network FROM campaign_delivery_posts post
                WHERE post.delivery_id = d.id) AS network
         FROM campaign_deliveries d
         JOIN campaigns c ON c.id = d.campaign_id
         LEFT JOIN users author ON author.id = c.created_by
        WHERE d.event_key = current_edition() AND d.status <> 'canceled' AND ($8::boolean IS NULL OR c.is_template = $8)
          AND COALESCE(author.is_test_account, false) = $1
          AND ($2::text IS NULL OR d.kind = $2)
          AND ($11::text[] IS NULL OR ${matchesAllTokens("d.name", "$11")})),
     placed AS (
       SELECT *, CASE WHEN out_at IS NOT NULL THEN out_at
                      WHEN campaign_status = 'active' THEN planned_at END AS day_at
         FROM outgoing)
     SELECT id, campaign_id, campaign_name, network, out_at, count(*) OVER ()::int AS total
       FROM placed
      WHERE CASE WHEN $3::boolean IS NULL THEN (campaign_status = 'archived') = $10
                 WHEN $3 THEN day_at IS NOT NULL
                   AND ($4::timestamptz IS NULL OR day_at >= $4)
                   AND ($5::timestamptz IS NULL OR day_at < $5)
                 ELSE day_at IS NULL AND campaign_status = 'active' END
      ORDER BY CASE WHEN $3 THEN day_at END, updated_at DESC, id DESC LIMIT $6 OFFSET $7`,
    [
      await isSyntheticOperator(pool, actorId),
      kind ?? null,
      dated,
      from ?? null,
      to ?? null,
      limit,
      offset,
      template,
      (await readEventSettings(pool, "viewed")).timezone,
      archived,
      q ? likeTokens(q) : null,
    ],
  );
  const deliveries = new Map(
    (
      await readDeliveries(
        pool,
        rows.map(({ id }) => id),
      )
    ).map((delivery) => [delivery.id, delivery]),
  );
  const items = rows.flatMap((row): CampaignOutgoing[] => {
    const delivery = deliveries.get(row.id);
    if (!delivery) return [];
    return [
      {
        ...delivery,
        campaign: { id: row.campaign_id, name: row.campaign_name },
        network: row.network,
        outAt: row.out_at?.toISOString() ?? null,
      },
    ];
  });
  return { items, total: rows[0]?.total ?? 0 };
}
