import type { CampaignScheduledSend, CampaignScheduledSendStatus } from "@hackos/shared/campaigns";
import type { PoolClient } from "pg";
import type { Queryable } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { AUTHOR_COLUMNS, type AuthorRow, joinPerson, presentAuthor } from "./author.js";

interface ScheduledSendRow extends AuthorRow {
  id: number;
  delivery_id: number;
  revision: number;
  status: CampaignScheduledSendStatus;
  send_at: Date;
  time_zone: string;
  error: string | null;
  created_at: Date;
  finished_at: Date | null;
}

const present = (row: ScheduledSendRow): CampaignScheduledSend => ({
  id: row.id,
  revision: row.revision,
  status: row.status,
  schedule: { at: row.send_at.toISOString(), timeZone: row.time_zone },
  error: row.error,
  author: presentAuthor(row),
  createdAt: row.created_at.toISOString(),
  finishedAt: row.finished_at?.toISOString() ?? null,
});

const SELECT_SCHEDULED_SEND = `s.id, s.delivery_id, s.revision, s.status, s.send_at, s.time_zone,
    s.error, s.created_at, s.finished_at, ${AUTHOR_COLUMNS}
  FROM campaign_scheduled_sends s ${joinPerson("author", "s.scheduled_by")}`;

export async function readScheduledSend(
  db: Queryable,
  { deliveryId, scheduledSendId }: { deliveryId: number; scheduledSendId: number },
): Promise<CampaignScheduledSend | null> {
  const { rows } = await db.query<ScheduledSendRow>(
    `SELECT ${SELECT_SCHEDULED_SEND} WHERE s.id = $1 AND s.delivery_id = $2`,
    [scheduledSendId, deliveryId],
  );
  return rows[0] ? present(rows[0]) : null;
}

/** The last one of each delivery, by the id of the delivery. */
export async function readLastScheduledSends(
  db: Queryable,
  deliveryIds: readonly number[],
): Promise<Map<number, CampaignScheduledSend>> {
  const { rows } = await db.query<ScheduledSendRow>(
    `SELECT DISTINCT ON (s.delivery_id) ${SELECT_SCHEDULED_SEND}
      WHERE s.delivery_id = ANY($1::int[]) ORDER BY s.delivery_id, s.id DESC`,
    [deliveryIds],
  );
  return new Map(rows.map((row) => [row.delivery_id, present(row)]));
}

/** `error` says why when nobody asked for exactly this. The caller holds the campaign's lock. */
export async function cancelScheduledSends(
  client: PoolClient,
  { campaignId, deliveryId }: { campaignId: number; deliveryId?: number },
  { actorId, error }: { actorId: number; error: string | null },
): Promise<void> {
  const { rows } = await client.query<{ id: number; delivery_id: number }>(
    `UPDATE campaign_scheduled_sends s SET status = 'canceled', error = $3, finished_at = now()
       FROM campaign_deliveries d
      WHERE d.id = s.delivery_id AND d.campaign_id = $1 AND ($2::int IS NULL OR d.id = $2)
        AND s.status = 'scheduled'
      RETURNING s.id, s.delivery_id`,
    [campaignId, deliveryId ?? null, error],
  );
  for (const row of rows) {
    await audit(client, {
      actorId,
      entityType: "campaign_delivery",
      entityId: row.delivery_id,
      action: "send_schedule_canceled",
      ...(error && { reason: error }),
      after: { campaignId, scheduledSendId: row.id },
    });
  }
}
