import type {
  CampaignAsset,
  CampaignAssetPage,
  CampaignAuthor,
  CampaignStatus,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { FastifyRequest } from "fastify";
import type { PoolClient } from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { deleteObject } from "../../lib/storage.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";
import { type ReceivedFile, receiveCampaignFile } from "./asset-files.js";
import { AUTHOR_COLUMNS, type AuthorRow, joinAuthor, presentAuthor } from "./author.js";
import type { AssetParams, CampaignListQuery } from "./schemas.js";
import { getCampaign, lockActiveCampaign } from "./service.js";

interface AssetRow extends AuthorRow {
  id: number;
  campaign_id: number;
  origin: CampaignAsset["origin"];
  kind: CampaignAsset["kind"];
  mime_type: string;
  size_bytes: number;
  width: number;
  height: number;
  duration_ms: number | null;
  sha256: string;
  file_name: string;
  storage_key: string;
  status: CampaignStatus;
  created_at: Date;
  updated_at: Date;
}

interface StoredAsset {
  asset: CampaignAsset;
  storageKey: string;
}

const SELECT_ASSET = `SELECT a.id, a.campaign_id, a.origin, a.kind, a.mime_type, a.size_bytes,
    a.width, a.height, a.duration_ms, a.sha256, a.file_name, a.storage_key, a.status,
    a.created_at, a.updated_at, ${AUTHOR_COLUMNS}
  FROM campaign_assets a ${joinAuthor("a")}
  WHERE a.event_key = current_edition() AND a.campaign_id = $1`;

function present(row: AssetRow): CampaignAsset {
  const author: CampaignAuthor | null = presentAuthor(row);
  return {
    id: row.id,
    campaignId: row.campaign_id,
    origin: row.origin,
    kind: row.kind,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    durationMs: row.duration_ms,
    sha256: row.sha256,
    fileName: row.file_name,
    status: row.status,
    author,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

async function findAsset(
  db: Queryable,
  { id: campaignId, assetId }: AssetParams,
): Promise<StoredAsset> {
  const { rows } = await db.query<AssetRow>(`${SELECT_ASSET} AND a.id = $2`, [campaignId, assetId]);
  if (!rows[0]) {
    throw new NotFoundError("File not found", { code: ERROR_REASONS.CAMPAIGN_ASSET_NOT_FOUND });
  }
  return { asset: present(rows[0]), storageKey: rows[0].storage_key };
}

export async function listAssets(
  actorId: number,
  campaignId: number,
  query: CampaignListQuery,
): Promise<CampaignAssetPage> {
  await getCampaign(actorId, campaignId);
  const status = query.status ?? null;
  const { rows } = await pool.query<AssetRow>(
    `${SELECT_ASSET} AND ($2::text IS NULL OR a.status = $2)
      ORDER BY a.created_at DESC, a.id DESC LIMIT $3 OFFSET $4`,
    [campaignId, status, query.limit, query.offset],
  );
  const { rows: counted } = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM campaign_assets
      WHERE event_key = current_edition() AND campaign_id = $1
        AND ($2::text IS NULL OR status = $2)`,
    [campaignId, status],
  );
  return { items: rows.map(present), total: counted[0]?.total ?? 0 };
}

export async function getStoredAsset(actorId: number, params: AssetParams): Promise<StoredAsset> {
  await getCampaign(actorId, params.id);
  return findAsset(pool, params);
}

/** A retry that ran beside the first request finds its row and must not add another. */
async function findSameUpload(
  client: PoolClient,
  campaignId: number,
  { retryPrefix, facts }: ReceivedFile,
): Promise<CampaignAsset | null> {
  const { rows } = await client.query<AssetRow>(
    `${SELECT_ASSET} AND starts_with(a.storage_key, $2)`,
    [campaignId, retryPrefix],
  );
  if (!rows[0]) return null;
  if (rows[0].sha256 !== facts.sha256) {
    throw new ConflictError("Idempotency-Key reused with a different file", {
      code: ERROR_REASONS.IDEMPOTENCY_PAYLOAD_MISMATCH,
    });
  }
  return present(rows[0]);
}

async function insertUpload(
  client: PoolClient,
  actorId: number,
  campaignId: number,
  { storageKey, facts }: ReceivedFile,
): Promise<CampaignAsset> {
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO campaign_assets
       (campaign_id, origin, kind, mime_type, size_bytes, width, height, duration_ms, sha256,
        file_name, storage_key, created_by)
     VALUES ($1, 'uploaded', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [
      campaignId,
      facts.kind,
      facts.mimeType,
      facts.sizeBytes,
      facts.width,
      facts.height,
      facts.durationMs,
      facts.sha256,
      facts.fileName,
      storageKey,
      actorId,
    ],
  );
  const { id: assetId } = rows[0] as { id: number };
  await audit(client, {
    actorId,
    entityType: "campaign_asset",
    entityId: assetId,
    action: "uploaded",
    after: { campaignId, status: "active", kind: facts.kind, sizeBytes: facts.sizeBytes },
  });
  return (await findAsset(client, { id: campaignId, assetId })).asset;
}

/** The commit can fail after the object exists, and also succeed without the answer arriving. */
async function deleteIfUnrecorded(campaignId: number, storageKey: string): Promise<void> {
  await withTransaction(async (client) => {
    await client.query("SELECT 1 FROM campaigns WHERE id = $1 FOR UPDATE", [campaignId]);
    const { rowCount } = await client.query(
      "SELECT 1 FROM campaign_assets WHERE storage_key = $1",
      [storageKey],
    );
    if (rowCount === 0) await deleteObject(storageKey);
  });
}

async function recordUpload(
  req: FastifyRequest,
  actorId: number,
  campaignId: number,
  file: ReceivedFile,
): Promise<CampaignAsset> {
  let isPublishing = false;
  try {
    return await withTransaction(async (client) => {
      await lockActiveCampaign(client, actorId, campaignId);
      const same = await findSameUpload(client, campaignId, file);
      if (same) {
        await file.staged.discard();
        return same;
      }
      const asset = await insertUpload(client, actorId, campaignId, file);
      isPublishing = true;
      await file.staged.publish();
      return asset;
    });
  } catch (err) {
    await file.staged.discard();
    if (isPublishing) {
      await deleteIfUnrecorded(campaignId, file.storageKey).catch((cleanupErr) =>
        req.log.error({ err: cleanupErr }, "Could not check an unrecorded campaign file"),
      );
    }
    throw err;
  }
}

/** The campaign is locked only at the end: a slow upload must not stop everyone else's edits. */
export async function uploadAsset(
  req: FastifyRequest,
  actorId: number,
  campaignId: number,
): Promise<CampaignAsset> {
  await withTransaction((client) => lockActiveCampaign(client, actorId, campaignId));
  return recordUpload(req, actorId, campaignId, await receiveCampaignFile(req, campaignId));
}

/** Repeating it returns the asset without a second audit entry. */
export async function setAssetStatus(
  actorId: number,
  params: AssetParams,
  status: CampaignStatus,
): Promise<CampaignAsset> {
  return withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, params.id);
    const { asset: before } = await findAsset(client, params);
    if (before.status === status) return before;
    await client.query("UPDATE campaign_assets SET status = $2 WHERE id = $1", [
      params.assetId,
      status,
    ]);
    await audit(client, {
      actorId,
      entityType: "campaign_asset",
      entityId: params.assetId,
      action: status === "archived" ? "archived" : "restored",
      before: { campaignId: params.id, status: before.status },
      after: { status },
    });
    return (await findAsset(client, params)).asset;
  });
}

/** Any version counts, not only the latest: it must render the same later. */
async function assertUnused(client: PoolClient, { id, assetId }: AssetParams): Promise<void> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM campaign_piece_versions v JOIN campaign_pieces p ON p.id = v.piece_id
      WHERE p.campaign_id = $1
        AND jsonb_path_exists(v.content, '$.*.images.* ? (@ == $asset)',
                              jsonb_build_object('asset', $2::int))
      LIMIT 1`,
    [id, assetId],
  );
  if (rowCount) {
    throw new ConflictError("A version of a piece uses this file", {
      code: ERROR_REASONS.CAMPAIGN_ASSET_IN_USE,
    });
  }
}

/** The object goes last: if storage fails, the row stays and deleting can be tried again. */
export async function deleteAsset(actorId: number, params: AssetParams): Promise<void> {
  await withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, params.id);
    const { asset, storageKey } = await findAsset(client, params);
    await assertUnused(client, params);
    await client.query("DELETE FROM campaign_assets WHERE id = $1", [params.assetId]);
    await audit(client, {
      actorId,
      entityType: "campaign_asset",
      entityId: params.assetId,
      action: "deleted",
      before: { campaignId: params.id, status: asset.status, kind: asset.kind },
    });
    await deleteObject(storageKey);
  });
}
