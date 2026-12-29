import type {
  CampaignNetwork,
  CampaignPublication,
  CampaignPublicationCorrection,
  CampaignPublicationStatus,
  CampaignPublishedContent,
} from "@hackos/shared/campaigns";
import type { PoolClient } from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { withClosedEditionWrites } from "../../lib/edition.js";
import { AUTHOR_COLUMNS, type AuthorRow, joinAuthor, presentAuthor } from "./author.js";
import { tellWhoCanPublish } from "./publication-notice.js";
import type { SocialMediaType } from "./social/provider.js";

/**
 * #1420: every change a worker makes to a publication. Whoever changes a `scheduled` one locks its
 * campaign first, as a person who cancels it does, so exactly one of them wins.
 */

/** What is sent, with the provider's reference of each file, which never leaves the server. */
export interface SavedContent extends Omit<CampaignPublishedContent, "files"> {
  files: (CampaignPublishedContent["files"][number] & {
    mimeType: SocialMediaType;
    reference: string;
  })[];
}

interface PublicationRow extends AuthorRow {
  id: number;
  delivery_id: number;
  revision: number;
  status: CampaignPublicationStatus;
  publish_at: Date;
  time_zone: string | null;
  content: SavedContent | null;
  called_at: Date | null;
  provider_post_id: string | null;
  url: string | null;
  error: string | null;
  provider_reason: string | null;
  created_at: Date;
  finished_at: Date | null;
  correction: CorrectionRow | null;
}

type CorrectionRow = Pick<
  CampaignPublicationCorrection,
  "id" | "text" | "title" | "isConfirmed" | "createdAt"
> &
  AuthorRow;

/** Longer than the five calls to the network of one correction, of 15 s each. */
export const CORRECTION_SECONDS = 90;

const LAST_CORRECTION = `SELECT to_jsonb(last) AS correction FROM (
    SELECT c.id, c.text, c.title, c.created_at AS "createdAt",
           CASE WHEN c.is_confirmed IS NULL
                 AND c.created_at > now() - interval '1 second' * ${CORRECTION_SECONDS}
                THEN NULL ELSE c.is_confirmed IS TRUE END AS "isConfirmed",
           ${AUTHOR_COLUMNS}
      FROM campaign_publication_corrections c ${joinAuthor("c")}
     WHERE c.publication_id = p.id ORDER BY c.id DESC LIMIT 1) last`;

const SELECT_PUBLICATION = `SELECT p.id, p.delivery_id, p.revision, p.status, p.publish_at, p.time_zone,
    p.content, p.called_at, p.provider_post_id, p.url, p.error, p.provider_reason, p.created_at,
    p.finished_at, ${AUTHOR_COLUMNS}, correction.correction
  FROM campaign_publications p ${joinAuthor("p")}
  LEFT JOIN LATERAL (${LAST_CORRECTION}) correction ON true
  WHERE p.event_key = current_edition() AND p.delivery_id = $1`;

function riskOf({ status, provider_post_id }: PublicationRow): CampaignPublication["risk"] {
  if (status !== "unknown") return null;
  return provider_post_id ? "held_by_provider" : "may_be_published";
}

const scheduleOf = ({ publish_at, time_zone }: Pick<PublicationRow, "publish_at" | "time_zone">) =>
  time_zone ? { at: publish_at.toISOString(), timeZone: time_zone } : null;

function publicContent({ called_at, content }: PublicationRow): CampaignPublication["content"] {
  if (!content || !called_at) return null;
  return { ...content, files: content.files.map(({ reference: _, ...file }) => file) };
}

function presentCorrection(row: CorrectionRow | null): CampaignPublicationCorrection | null {
  if (!row) return null;
  const { id, text, title, isConfirmed, createdAt } = row;
  const at = new Date(createdAt).toISOString();
  return { ...{ id, text, title, isConfirmed }, author: presentAuthor(row), createdAt: at };
}

function present(row: PublicationRow): CampaignPublication {
  return {
    id: row.id,
    deliveryId: row.delivery_id,
    revision: row.revision,
    status: row.status,
    schedule: scheduleOf(row),
    error: row.error,
    providerReason: row.provider_reason,
    risk: riskOf(row),
    providerPostId: row.provider_post_id,
    url: row.url,
    content: publicContent(row),
    author: presentAuthor(row),
    createdAt: row.created_at.toISOString(),
    sentAt: row.called_at?.toISOString() ?? null,
    finishedAt: row.finished_at?.toISOString() ?? null,
    correction: presentCorrection(row.correction),
  };
}

/** Of many deliveries, only what a list says about each one. */
export async function readLastPublicationStates(
  db: Queryable,
  deliveryIds: readonly number[],
): Promise<Map<number, Pick<CampaignPublication, "revision" | "status" | "schedule">>> {
  const { rows } = await db.query<
    Pick<PublicationRow, "delivery_id" | "revision" | "status" | "publish_at" | "time_zone">
  >(
    `SELECT DISTINCT ON (delivery_id) delivery_id, revision, status, publish_at, time_zone
       FROM campaign_publications WHERE delivery_id = ANY($1::int[])
      ORDER BY delivery_id, id DESC`,
    [deliveryIds],
  );
  return new Map(
    rows.map((row) => [
      row.delivery_id,
      { revision: row.revision, status: row.status, schedule: scheduleOf(row) },
    ]),
  );
}

export async function readLastPublication(
  db: Queryable,
  deliveryId: number,
): Promise<CampaignPublication | null> {
  const { rows } = await db.query<PublicationRow>(
    `${SELECT_PUBLICATION} ORDER BY p.id DESC LIMIT 1`,
    [deliveryId],
  );
  return rows[0] ? present(rows[0]) : null;
}

export async function readPublication(
  db: Queryable,
  { deliveryId, publicationId }: { deliveryId: number; publicationId: number },
): Promise<CampaignPublication | null> {
  const { rows } = await db.query<PublicationRow>(`${SELECT_PUBLICATION} AND p.id = $2`, [
    deliveryId,
    publicationId,
  ]);
  return rows[0] ? present(rows[0]) : null;
}

export async function readPublications(
  db: Queryable,
  deliveryId: number,
  { limit, offset }: { limit: number; offset: number },
): Promise<CampaignPublication[]> {
  const { rows } = await db.query<PublicationRow>(
    `${SELECT_PUBLICATION} ORDER BY p.id DESC LIMIT $2 OFFSET $3`,
    [deliveryId, limit, offset],
  );
  return rows.map(present);
}

/**
 * The edition can close between the call and its answer, and what happened has to be known all the
 * same. What sends anything checks by itself that the edition is open.
 */
export const recording = <T>(write: (client: PoolClient) => Promise<T>): Promise<T> =>
  withTransaction((client) => withClosedEditionWrites(client, () => write(client)));

/** The ones that have not started. Nothing sent is touched: it cannot be taken back. */
export async function cancelScheduled(
  client: PoolClient,
  { campaignId, closedEditions = false }: { campaignId?: number; closedEditions?: boolean },
  { actorId, reason }: { actorId: number | null; reason: string },
): Promise<void> {
  const { rows } = await client.query<{ id: number; delivery_id: number; campaign_id: number }>(
    `UPDATE campaign_publications p
        SET status = 'canceled', error = $3, finished_at = now(), due_at = NULL, lease_token = NULL
       FROM campaign_deliveries d
      WHERE d.id = p.delivery_id AND p.status = 'scheduled'
        AND (d.campaign_id = $1
             OR ($2 AND p.event_key IN (SELECT event_key FROM editions WHERE status = 'closed')))
      RETURNING p.id, p.delivery_id, d.campaign_id`,
    [campaignId ?? null, closedEditions, reason],
  );
  for (const row of rows) {
    await audit(client, {
      actorId,
      ...(actorId === null && { source: "system" }),
      entityType: "campaign_delivery",
      entityId: row.delivery_id,
      action: "publication_canceled",
      after: { campaignId: row.campaign_id, publicationId: row.id, reason },
    });
  }
}

export const cancelScheduledOfClosedEditions = (reason: string): Promise<void> =>
  recording((client) =>
    cancelScheduled(client, { closedEditions: true }, { actorId: null, reason }),
  );

/** One publication in the hands of one worker, for as long as its lease lasts. */
export interface PublicationClaim {
  id: number;
  token: string;
  eventKey: string;
  deliveryId: number;
  /** It cannot change while the publication is alive. */
  network: CampaignNetwork;
  revision: number;
  /** Whoever chose its time. Null once their account is closed. */
  createdBy: number | null;
  /** As it was when it was claimed. */
  status: CampaignPublicationStatus;
  publishAt: Date;
  key: string;
  content: SavedContent | null;
  calledAt: Date | null;
  providerPostId: string | null;
  isDoubtTold: boolean;
}

/** Longer than the slowest call: Discord's, with 30 s of checks and 80 s to send the files. */
export const LEASE_SECONDS = 180;

export async function claimNextPublication(): Promise<PublicationClaim | null> {
  return recording(async (client) => {
    const { rows } = await client.query<PublicationClaim>(
      `WITH due AS (
         SELECT id FROM campaign_publications WHERE due_at <= now()
          ORDER BY due_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
       )
       UPDATE campaign_publications p
          SET lease_token = gen_random_uuid(), due_at = now() + interval '1 second' * $1
         FROM due WHERE p.id = due.id
       RETURNING p.id, p.lease_token AS token, p.event_key AS "eventKey",
         p.delivery_id AS "deliveryId",
         (SELECT network FROM campaign_delivery_posts d WHERE d.delivery_id = p.delivery_id) AS network,
         p.revision, p.created_by AS "createdBy", p.status, p.publish_at AS "publishAt",
         p.attempt_key AS key, p.content, p.called_at AS "calledAt",
         p.provider_post_id AS "providerPostId", p.is_doubt_told AS "isDoubtTold"`,
      [LEASE_SECONDS],
    );
    return rows[0] ?? null;
  });
}

/** False when the publication is not the caller's any more: a person or another worker has it. */
export async function extendLease(claim: PublicationClaim, seconds: number): Promise<boolean> {
  const { rowCount } = await pool.query(
    `UPDATE campaign_publications SET due_at = now() + interval '1 second' * $3
      WHERE id = $1 AND lease_token = $2`,
    [claim.id, claim.token, seconds],
  );
  return rowCount === 1;
}

/**
 * Before anything leaves. With `content`, the call to the provider is next: once this is
 * committed, only an answer can prove that the post is not published.
 */
export async function markPublishing(
  client: PoolClient,
  claim: PublicationClaim,
  content: SavedContent | null,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE campaign_publications
        SET status = 'publishing', error = NULL, provider_reason = NULL,
            content = COALESCE($3::jsonb, content),
            called_at = CASE WHEN $3::jsonb IS NULL THEN called_at ELSE now() END,
            due_at = now() + interval '1 second' * $4
      WHERE id = $1 AND lease_token = $2`,
    [claim.id, claim.token, content && JSON.stringify(content), LEASE_SECONDS],
  );
  return rowCount === 1;
}

export interface PublicationResult {
  status: Exclude<CampaignPublicationStatus, "publishing" | "canceled">;
  /** Null when there is nothing else to do with it. */
  dueInSeconds: number | null;
  error?: string;
  reason?: string | null;
  providerPostId?: string;
  url?: string | null;
}

/** The first looks settle most doubts, and a notice for each slow answer would teach people to ignore them. */
const TELL_DOUBT_AFTER_MS = 5 * 60_000;

function noticeOf(
  { status: before, calledAt, isDoubtTold }: PublicationClaim,
  { status, error }: PublicationResult,
) {
  if (status === "failed" && before !== "failed") {
    return { template: "campaign.postNotPublished" as const, reasonCode: error };
  }
  const isOld = calledAt !== null && Date.now() - calledAt.getTime() >= TELL_DOUBT_AFTER_MS;
  if (status !== "unknown" || isDoubtTold || !isOld) return null;
  return { template: "campaign.postInDoubt" as const };
}

const AUDITED = ["accepted", "published", "failed", "unknown"] as const;

/** Gives the publication back with what was learned. False, and nothing done, if it is not the caller's. */
export async function release(
  client: PoolClient,
  claim: PublicationClaim,
  result: PublicationResult,
): Promise<boolean> {
  const { status, dueInSeconds, error, reason, providerPostId, url } = result;
  const notice = noticeOf(claim, result);
  const { rows } = await client.query<{ campaign_id: number }>(
    `UPDATE campaign_publications p
        SET status = $3, due_at = now() + interval '1 second' * $4, lease_token = NULL,
            error = $5, provider_reason = $6,
            provider_post_id = COALESCE($7, p.provider_post_id), url = COALESCE($8, p.url),
            called_at = CASE WHEN $3 = 'scheduled' THEN NULL ELSE p.called_at END,
            is_doubt_told = p.is_doubt_told OR $9,
            finished_at = CASE WHEN $3 NOT IN ('published', 'failed') THEN NULL
                               WHEN p.status = $3 THEN p.finished_at ELSE now() END
       FROM campaign_deliveries d
      WHERE p.id = $1 AND p.lease_token = $2 AND d.id = p.delivery_id
      RETURNING d.campaign_id`,
    [
      claim.id,
      claim.token,
      status,
      dueInSeconds,
      error ?? null,
      reason ?? null,
      providerPostId ?? null,
      url ?? null,
      notice?.template === "campaign.postInDoubt",
    ],
  );
  if (!rows[0]) return false;
  if (notice) await tellWhoCanPublish(client, claim, notice);
  const audited = AUDITED.find((candidate) => candidate === status);
  if (status === claim.status || !audited) return true;
  await audit(client, {
    actorId: null,
    source: "system",
    entityType: "campaign_delivery",
    entityId: claim.deliveryId,
    action: `publication_${audited}`,
    after: {
      ...{ campaignId: rows[0].campaign_id, publicationId: claim.id, revision: claim.revision },
      ...(error && { reason: error }),
    },
  });
  return true;
}

export const settle = (claim: PublicationClaim, result: PublicationResult): Promise<boolean> =>
  recording((client) => release(client, claim, result));

/**
 * #1420: a webhook only saves time, so it asks for a look and says nothing else. What a person has
 * closed after looking at the network stays closed.
 */
export async function lookSoon({
  providerPostId,
  key,
}: {
  providerPostId: string;
  key: string | null;
}): Promise<void> {
  await recording((client) =>
    client.query(
      `UPDATE campaign_publications SET due_at = now()
        WHERE status IN ('accepted', 'unknown', 'published') AND lease_token IS NULL AND NOT is_declared
          AND (provider_post_id = $1 OR attempt_key::text = $2)`,
      [providerPostId, key],
    ),
  );
}
