import type {
  CampaignAsset,
  CampaignAssetPage,
  CampaignAssetSource,
  CampaignAuthor,
  CampaignStatus,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { FastifyRequest } from "fastify";
import type { PoolClient } from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { likeContains } from "../../lib/like.js";
import { type FileRecord, recordStagedFile, type StagedFile } from "../../lib/staged-files.js";
import { deleteObject } from "../../lib/storage.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";
import { type FileFacts, type ReceivedFile, receiveCampaignFile } from "./asset-files.js";
import { AUTHOR_COLUMNS, type AuthorRow, joinAuthor, presentAuthor } from "./author.js";
import type { AssetListQuery, AssetParams } from "./schemas.js";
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
  may_carry_location: boolean;
  status: CampaignStatus;
  created_at: Date;
  updated_at: Date;
  made_from: CampaignAssetSource | null;
}

export interface StoredAsset {
  asset: CampaignAsset;
  storageKey: string;
}

const FROM_ASSETS = `FROM campaign_assets a ${joinAuthor("a")}
  LEFT JOIN campaign_renders r ON r.asset_id = a.id
  LEFT JOIN campaign_piece_versions v ON v.id = r.version_id
  LEFT JOIN campaign_pieces p ON p.id = v.piece_id
  WHERE a.event_key = current_edition() AND a.campaign_id = $1`;

const SELECT_ASSET = `SELECT a.id, a.campaign_id, a.origin, a.kind, a.mime_type, a.size_bytes,
    a.width, a.height, a.duration_ms, a.sha256, a.file_name, a.storage_key, a.status,
    a.may_carry_location, a.created_at, a.updated_at, ${AUTHOR_COLUMNS},
    CASE WHEN p.id IS NOT NULL THEN json_build_object('pieceId', p.id, 'pieceName', p.name,
      'version', v.number, 'language', r.language, 'format', r.format) END AS made_from
  ${FROM_ASSETS}`;

function present(row: AssetRow): CampaignAsset {
  const author: CampaignAuthor | null = presentAuthor(row);
  return {
    id: row.id,
    campaignId: row.campaign_id,
    origin: row.origin,
    madeFrom: row.made_from,
    kind: row.kind,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    durationMs: row.duration_ms,
    sha256: row.sha256,
    fileName: row.file_name,
    // A render never carries metadata, also those made before the column existed.
    ...(row.origin === "uploaded" && row.may_carry_location && { mayCarryLocation: true }),
    status: row.status,
    author,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function findAsset(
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
  { status, origin, kind, q, limit, offset }: AssetListQuery,
): Promise<CampaignAssetPage> {
  await getCampaign(actorId, campaignId);
  const matching = `AND ($2::text IS NULL OR a.status = $2)
    AND ($3::text IS NULL OR a.origin = $3) AND ($4::text IS NULL OR a.kind = $4)
    AND ($5::text IS NULL OR unaccent(a.file_name) ILIKE unaccent($5)
      OR unaccent(p.name) ILIKE unaccent($5))`;
  const filter = [
    ...[campaignId, status ?? null, origin ?? null, kind ?? null],
    q ? likeContains(q) : null,
  ];
  const { rows } = await pool.query<AssetRow>(
    `${SELECT_ASSET} ${matching} ORDER BY a.created_at DESC, a.id DESC LIMIT $6 OFFSET $7`,
    [...filter, limit, offset],
  );
  const { rows: counted } = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total ${FROM_ASSETS} ${matching}`,
    filter,
  );
  return { items: rows.map(present), total: counted[0]?.total ?? 0 };
}

/** Newest first, as the library shows them. An id the campaign does not have is left out. */
export async function findAssets(
  db: Queryable,
  campaignId: number,
  assetIds: readonly number[],
): Promise<StoredAsset[]> {
  const { rows } = await db.query<AssetRow>(
    `${SELECT_ASSET} AND a.id = ANY($2::int[]) ORDER BY a.created_at DESC, a.id DESC`,
    [campaignId, assetIds],
  );
  return rows.map((row) => ({ asset: present(row), storageKey: row.storage_key }));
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

export interface NewAsset {
  campaignId: number;
  origin: CampaignAsset["origin"];
  facts: FileFacts;
  storageKey: string;
  createdBy: number | null;
}

export async function insertAsset(
  client: PoolClient,
  { campaignId, origin, facts, storageKey, createdBy }: NewAsset,
): Promise<number> {
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO campaign_assets
       (campaign_id, origin, kind, mime_type, size_bytes, width, height, duration_ms, sha256,
        file_name, may_carry_location, storage_key, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
    [
      campaignId,
      origin,
      facts.kind,
      facts.mimeType,
      facts.sizeBytes,
      facts.width,
      facts.height,
      facts.durationMs,
      facts.sha256,
      facts.fileName,
      facts.mayCarryLocation,
      storageKey,
      createdBy,
    ],
  );
  const { id } = rows[0] as { id: number };
  await audit(client, {
    actorId: origin === "uploaded" ? createdBy : null,
    ...(origin === "generated" && { source: "system" }),
    entityType: "campaign_asset",
    entityId: id,
    action: origin,
    after: { campaignId, status: "active", kind: facts.kind, sizeBytes: facts.sizeBytes },
  });
  return id;
}

/** `record` must lock the campaign first. */
export function recordCampaignFile<T>(
  campaignId: number,
  file: StagedFile,
  record: FileRecord<T>["record"],
): Promise<T> {
  return recordStagedFile(file, {
    record,
    isRecorded: async (client) => {
      await client.query("SELECT 1 FROM campaigns WHERE id = $1 FOR UPDATE", [campaignId]);
      const { rowCount } = await client.query(
        "SELECT 1 FROM campaign_assets WHERE storage_key = $1",
        [file.storageKey],
      );
      return rowCount !== 0;
    },
  });
}

/** The campaign is locked only at the end: a slow upload must not stop everyone else's edits. */
export async function uploadAsset(
  req: FastifyRequest,
  actorId: number,
  campaignId: number,
): Promise<CampaignAsset> {
  await withTransaction((client) => lockActiveCampaign(client, actorId, campaignId));
  const file = await receiveCampaignFile(req, campaignId);
  return recordCampaignFile(campaignId, file, async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    const same = await findSameUpload(client, campaignId, file);
    if (same) return { value: same, isNew: false };
    const { facts, storageKey } = file;
    const assetId = await insertAsset(client, {
      campaignId,
      origin: "uploaded",
      facts,
      storageKey,
      createdBy: actorId,
    });
    const { asset } = await findAsset(client, { id: campaignId, assetId });
    return { value: asset, isNew: true };
  });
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

/**
 * Any version counts, not only the latest: it must render the same later. So does any delivery
 * that can still go out; a canceled one never will, so it does not hold a private file.
 */
async function assertUnused(client: PoolClient, { id, assetId }: AssetParams): Promise<void> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM campaign_piece_versions v JOIN campaign_pieces p ON p.id = v.piece_id
      WHERE p.campaign_id = $1
        AND jsonb_path_exists(v.content, '$.*.images.* ? (@ == $asset)',
                              jsonb_build_object('asset', $2::int))
     UNION ALL
     SELECT 1 FROM campaign_delivery_items i JOIN campaign_deliveries d ON d.id = i.delivery_id
      WHERE i.asset_id = $2 AND d.status <> 'canceled'
      LIMIT 1`,
    [id, assetId],
  );
  if (rowCount) {
    throw new ConflictError("A version of a piece or a delivery uses this file", {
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
    // Only canceled deliveries are left with it.
    await client.query("DELETE FROM campaign_delivery_items WHERE asset_id = $1", [params.assetId]);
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
