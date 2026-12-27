import type { CampaignRender, CampaignRenderChange } from "@hackos/shared/campaigns";
import { EDITION_CLOSED_CODE } from "@hackos/shared/editions";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS } from "@hackos/shared/events";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import { campaignsTopicForFixture } from "../../lib/active-broadcast.js";
import { afterCommit } from "../../lib/after-commit.js";
import { withClosedEditionWrites } from "../../lib/edition.js";
import { renderFilesPrefix } from "../../lib/profile-files.js";
import { broadcast } from "../../lib/sse.js";
import { deletePrefix } from "../../lib/storage.js";

/**
 * #1420: every change of a render's state. A worker holds a render through its lease: the token
 * proves the row is still its own, so a cancel, a lost worker or a removed campaign make whatever
 * it tries to write afterwards do nothing.
 */
export interface RenderLease {
  id: number;
  token: string;
  eventKey: string;
}

export const RENDER_MAX_ATTEMPTS = 3;
const LEASE_SECONDS = 60;
const RETRY_BASE_SECONDS = 30;

const LEASED_UNTIL = `now() + interval '${LEASE_SECONDS} seconds'`;
const RELEASED = "lease_token = NULL, leased_until = NULL";
const PENDING = "status IN ('queued', 'running')";
const CLOSED_EDITIONS = "(SELECT event_key FROM editions WHERE status = 'closed')";

const idsOf = (rows: { id: number }[]) => rows.map(({ id }) => id);

/** Sends where these renders are now to whoever can read campaigns, once the change is saved. */
export async function announceRenders(ids: readonly number[]): Promise<void> {
  if (ids.length === 0) return;
  await afterCommit("campaign renders", async () => {
    const { rows } = await pool.query<{
      campaignId: number;
      synthetic: boolean;
      renders: CampaignRenderChange["renders"];
    }>(
      `SELECT r.campaign_id AS "campaignId", COALESCE(owner.is_test_account, false) AS synthetic,
              jsonb_agg(jsonb_build_object('id', r.id, 'pieceId', v.piece_id, 'status', r.status,
                'progress', r.progress, 'error', r.error, 'assetId', r.asset_id)
                ORDER BY r.id) AS renders
         FROM campaign_renders r
         JOIN campaign_piece_versions v ON v.id = r.version_id
         JOIN campaigns c ON c.id = r.campaign_id
         LEFT JOIN users owner ON owner.id = c.created_by
        WHERE r.id = ANY($1::int[]) GROUP BY 1, 2`,
      [ids],
    );
    for (const { synthetic, campaignId, renders } of rows) {
      const change: CampaignRenderChange = { campaignId, renders };
      await broadcast(campaignsTopicForFixture(synthetic), EVENTS.CAMPAIGN_RENDER_CHANGED, change);
    }
  });
}

/** Whoever calls it holds the campaign's lock and announces the result after committing. */
export async function cancelPendingRenders(
  client: PoolClient,
  { campaignId, pieceId, renderId }: { campaignId: number; pieceId?: number; renderId?: number },
  reason: string | null,
): Promise<number[]> {
  const { rows } = await client.query<{ id: number }>(
    `UPDATE campaign_renders r
        SET status = 'canceled', error = $4, finished_at = now(), ${RELEASED}
       FROM campaign_piece_versions v
      WHERE v.id = r.version_id AND r.campaign_id = $1 AND r.${PENDING}
        AND ($2::int IS NULL OR v.piece_id = $2) AND ($3::int IS NULL OR r.id = $3)
      RETURNING r.id`,
    [campaignId, pieceId ?? null, renderId ?? null, reason],
  );
  return idsOf(rows);
}

/** A closed edition is read-only, so its pending renders end instead of waiting for good. */
export async function cancelRendersOfClosedEditions(): Promise<void> {
  const { rows: due } = await pool.query(
    `SELECT 1 FROM campaign_renders WHERE ${PENDING} AND event_key IN ${CLOSED_EDITIONS} LIMIT 1`,
  );
  if (due.length === 0) return;
  const canceled = await withTransaction((client) =>
    withClosedEditionWrites(client, async () => {
      const { rows } = await client.query<{ id: number }>(
        `UPDATE campaign_renders
            SET status = 'canceled', error = $1, finished_at = now(), ${RELEASED}
          WHERE ${PENDING} AND event_key IN ${CLOSED_EDITIONS} RETURNING id`,
        [EDITION_CLOSED_CODE],
      );
      return idsOf(rows);
    }),
  );
  await announceRenders(canceled);
}

/** The last try allowed ends the render. */
const brokenTry = (
  reason: "$2" | "$3",
) => `attempts = attempts + 1, error = ${reason}, progress = 0,
  status = CASE WHEN attempts + 1 >= ${RENDER_MAX_ATTEMPTS} THEN 'failed' ELSE 'queued' END,
  finished_at = CASE WHEN attempts + 1 >= ${RENDER_MAX_ATTEMPTS} THEN now() END,
  next_attempt_at = now() + interval '${RETRY_BASE_SECONDS} seconds' * power(2, attempts)`;

const LOST = `status = 'running' AND leased_until < now() AND event_key NOT IN ${CLOSED_EDITIONS}`;

/**
 * The lost worker may have died between storing its file and recording it. With the row locked it
 * cannot be recording it now, so whatever is in the render's folder belongs to nobody.
 */
async function recoverLostRender(id: number): Promise<boolean> {
  return withTransaction(async (client) => {
    const { rows } = await client.query<{ campaign_id: number }>(
      `SELECT campaign_id FROM campaign_renders WHERE id = $1 AND ${LOST} FOR UPDATE SKIP LOCKED`,
      [id],
    );
    if (!rows[0]) return false;
    await deletePrefix(renderFilesPrefix(rows[0].campaign_id, id));
    await client.query(
      `UPDATE campaign_renders SET ${brokenTry("$2")}, ${RELEASED} WHERE id = $1`,
      [id, ERROR_REASONS.CAMPAIGN_RENDER_FAILED],
    );
    return true;
  });
}

/** Its worker died: a render that had started spends a try, in case it is what killed it. */
export async function recoverLostRenders(): Promise<void> {
  const { rows } = await pool.query<{ id: number }>(
    `SELECT id FROM campaign_renders WHERE ${LOST} ORDER BY id`,
  );
  for (const { id } of rows) {
    if (await recoverLostRender(id)) await announceRenders([id]);
  }
}

/**
 * People take turns: next comes whoever was served longest ago, so a long list never keeps the
 * others waiting for more than one render each.
 */
export async function claimNextRender(): Promise<RenderLease | null> {
  const { rows } = await pool.query<RenderLease>(
    `WITH due AS (
       SELECT r.id FROM campaign_renders r
        WHERE r.status = 'queued' AND r.next_attempt_at <= now()
          AND (r.leased_until IS NULL OR r.leased_until < now())
          AND r.event_key NOT IN ${CLOSED_EDITIONS}
        ORDER BY (SELECT max(o.started_at) FROM campaign_renders o
                   WHERE o.created_by = r.created_by) NULLS FIRST, r.id
        LIMIT 1 FOR UPDATE OF r SKIP LOCKED
     )
     UPDATE campaign_renders r SET lease_token = gen_random_uuid(), leased_until = ${LEASED_UNTIL}
       FROM due WHERE r.id = due.id
     RETURNING r.id, r.lease_token AS token, r.event_key AS "eventKey"`,
  );
  return rows[0] ?? null;
}

/**
 * Keeps the lease, and saves the progress once the render worker has accepted the piece: until
 * then it is still queued. False when the render is not the caller's any more.
 */
export async function renewLease(lease: RenderLease, progress: number | null): Promise<boolean> {
  const { rowCount } = await pool.query(
    `UPDATE campaign_renders
        SET leased_until = ${LEASED_UNTIL}, progress = COALESCE($3::int, progress),
            status = CASE WHEN $3::int IS NULL THEN status ELSE 'running' END,
            error = CASE WHEN $3::int IS NULL THEN error END,
            started_at = CASE WHEN status = 'queued' AND $3::int IS NOT NULL THEN now()
                              ELSE started_at END
      WHERE id = $1 AND lease_token = $2`,
    [lease.id, lease.token, progress],
  );
  return rowCount === 1;
}

/** `changes` takes its values from `$3` on. */
async function release(lease: RenderLease, changes: string, ...values: unknown[]): Promise<void> {
  const { rowCount } = await pool.query(
    `UPDATE campaign_renders SET ${changes}, ${RELEASED} WHERE id = $1 AND lease_token = $2`,
    [lease.id, lease.token, ...values],
  );
  if (rowCount) await announceRenders([lease.id]);
}

/** Back to the queue without spending a try; `reason` says what it waits for. */
export async function requeueRender(
  lease: RenderLease,
  { seconds, reason }: { seconds: number; reason: CampaignRender["error"] },
): Promise<void> {
  await release(
    lease,
    `status = 'queued', progress = 0, error = $3,
     next_attempt_at = now() + interval '1 second' * $4::int`,
    reason,
    seconds,
  );
}

export async function recordBrokenTry(lease: RenderLease, reason: string): Promise<void> {
  await release(lease, brokenTry("$3"), reason);
}

export async function failRender(lease: RenderLease, reason: string): Promise<void> {
  await release(lease, `status = 'failed', error = $3, finished_at = now()`, reason);
}

/** Inside the transaction that saves the file, with the render's row locked by its token. */
export async function completeRender(
  client: PoolClient,
  { id }: RenderLease,
  { assetId, madeWith }: { assetId: number; madeWith: object },
): Promise<void> {
  await client.query(
    `UPDATE campaign_renders
        SET status = 'succeeded', progress = 100, error = NULL, finished_at = now(),
            asset_id = $2, made_with = $3::jsonb, ${RELEASED}
      WHERE id = $1`,
    [id, assetId, JSON.stringify(madeWith)],
  );
}
