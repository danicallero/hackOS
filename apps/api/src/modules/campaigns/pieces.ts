import { isDeepStrictEqual } from "node:util";
import { CAMPAIGN_DESIGN_TEMPLATE, type CampaignDesign } from "@hackos/shared/campaign-design";
import {
  type CampaignPiece,
  type CampaignPieceContent,
  type CampaignPieceDetail,
  type CampaignPiecePage,
  type CampaignPieceVersion,
  type CampaignPieceVersionPage,
  type CampaignPieceVersionSummary,
  type CampaignStatus,
  type CampaignTemplatePiecePage,
  missingCampaignPieceContent,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { LANGS, type Language } from "@hackos/shared/locale";
import type { PoolClient } from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { deleteObject } from "../../lib/storage.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../runtime/errors.js";
import { AUTHOR_COLUMNS, type AuthorRow, joinAuthor, presentAuthor } from "./author.js";
import { announceRenders, cancelPendingRenders } from "./render-state.js";
import type {
  CampaignListQuery,
  NewPieceInput,
  PieceOverviewQuery,
  PieceParams,
  PieceVersionListQuery,
  SavePieceVersionInput,
} from "./schemas.js";
import { getCampaign, lockActiveCampaign } from "./service.js";

interface PieceRow {
  id: number;
  campaign_id: number;
  name: string;
  template_id: string;
  status: CampaignStatus;
  latest_version: number;
  languages: string[];
  created_at: Date;
  updated_at: Date;
}

interface VersionSummaryRow extends AuthorRow {
  number: number;
  template_id: string;
  template_version: number;
  languages: string[];
  created_at: Date;
}

interface VersionRow extends VersionSummaryRow {
  content: CampaignPieceContent;
  design: CampaignDesign | null;
}

interface NewVersion {
  pieceId: number;
  number: number;
  templateId: string;
  templateVersion: number;
  content: CampaignPieceContent;
  design: CampaignDesign | undefined;
}

const LANGUAGES_OF_VERSION = "ARRAY(SELECT jsonb_object_keys(v.content)) AS languages";

const SELECT_PIECE = `SELECT p.id, p.campaign_id, p.name, p.template_id, p.status,
    p.latest_version, p.created_at, p.updated_at, ${LANGUAGES_OF_VERSION}
  FROM campaign_pieces p
  JOIN campaign_piece_versions v ON v.piece_id = p.id AND v.number = p.latest_version
  WHERE p.event_key = current_edition() AND p.campaign_id = $1`;

const VERSION_COLUMNS = `v.number, v.template_id, v.template_version, v.created_at,
  ${AUTHOR_COLUMNS}, ${LANGUAGES_OF_VERSION}`;

const FROM_VERSIONS = `FROM campaign_piece_versions v
  ${joinAuthor("v")}
  WHERE v.event_key = current_edition() AND v.piece_id = $1`;

function inLanguageOrder(languages: string[]): Language[] {
  return LANGS.filter((language) => languages.includes(language));
}

function presentPiece(row: PieceRow): CampaignPiece {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    name: row.name,
    templateId: row.template_id,
    status: row.status,
    latestVersion: row.latest_version,
    languages: inLanguageOrder(row.languages),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function presentSummary(row: VersionSummaryRow): CampaignPieceVersionSummary {
  return {
    number: row.number,
    template: { id: row.template_id, version: row.template_version },
    languages: inLanguageOrder(row.languages),
    author: presentAuthor(row),
    createdAt: row.created_at.toISOString(),
  };
}

export async function findPiece(
  db: Queryable,
  campaignId: number,
  pieceId: number,
): Promise<CampaignPiece> {
  const { rows } = await db.query<PieceRow>(`${SELECT_PIECE} AND p.id = $2`, [campaignId, pieceId]);
  if (!rows[0]) {
    throw new NotFoundError("Piece not found", { code: ERROR_REASONS.CAMPAIGN_PIECE_NOT_FOUND });
  }
  return presentPiece(rows[0]);
}

export async function findVersion(
  db: Queryable,
  pieceId: number,
  number: number,
): Promise<CampaignPieceVersion> {
  const { rows } = await db.query<VersionRow>(
    `SELECT ${VERSION_COLUMNS}, v.content, v.design ${FROM_VERSIONS} AND v.number = $2`,
    [pieceId, number],
  );
  if (!rows[0]) {
    throw new NotFoundError("Version not found", {
      code: ERROR_REASONS.CAMPAIGN_PIECE_VERSION_NOT_FOUND,
    });
  }
  return {
    ...presentSummary(rows[0]),
    content: rows[0].content,
    ...(rows[0].design && { design: rows[0].design }),
    missing: missingCampaignPieceContent(rows[0].content),
  };
}

async function withLatestVersion(
  db: Queryable,
  piece: CampaignPiece,
): Promise<CampaignPieceDetail> {
  return { ...piece, version: await findVersion(db, piece.id, piece.latestVersion) };
}

async function insertVersion(
  client: PoolClient,
  actorId: number,
  version: NewVersion,
): Promise<void> {
  await client.query(
    `INSERT INTO campaign_piece_versions
       (piece_id, number, template_id, template_version, content, design, created_by)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`,
    [
      version.pieceId,
      version.number,
      version.templateId,
      version.templateVersion,
      JSON.stringify(version.content),
      version.design ? JSON.stringify(version.design) : null,
      actorId,
    ],
  );
}

export async function listPieces(
  actorId: number,
  campaignId: number,
  query: CampaignListQuery,
): Promise<CampaignPiecePage> {
  await getCampaign(actorId, campaignId);
  const status = query.status ?? null;
  const { rows } = await pool.query<PieceRow>(
    `${SELECT_PIECE} AND ($2::text IS NULL OR p.status = $2)
      ORDER BY p.created_at DESC, p.id DESC LIMIT $3 OFFSET $4`,
    [campaignId, status, query.limit, query.offset],
  );
  const { rows: counted } = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM campaign_pieces
      WHERE event_key = current_edition() AND campaign_id = $1
        AND ($2::text IS NULL OR status = $2)`,
    [campaignId, status],
  );
  return { items: rows.map(presentPiece), total: counted[0]?.total ?? 0 };
}

/** The active pieces of the edition, of its templates or of the rest, the ones changed last first. */
export async function listAllPieces(
  actorId: number,
  { template, limit, offset }: PieceOverviewQuery,
): Promise<CampaignTemplatePiecePage> {
  const { rows } = await pool.query<PieceRow & { campaign_name: string; total: number }>(
    `SELECT p.id, p.campaign_id, p.name, p.template_id, p.status, p.latest_version, p.created_at,
            p.updated_at, ${LANGUAGES_OF_VERSION}, c.name AS campaign_name,
            count(*) OVER ()::int AS total
       FROM campaign_pieces p
       JOIN campaign_piece_versions v ON v.piece_id = p.id AND v.number = p.latest_version
       JOIN campaigns c ON c.id = p.campaign_id
       LEFT JOIN users author ON author.id = c.created_by
      WHERE p.event_key = current_edition() AND p.status = 'active'
        AND c.is_template = $4 AND c.status = 'active'
        AND COALESCE(author.is_test_account, false) = $1
      ORDER BY p.updated_at DESC, p.id DESC LIMIT $2 OFFSET $3`,
    [await isSyntheticOperator(pool, actorId), limit, offset, template],
  );
  const items = rows.map((row) => ({
    ...presentPiece(row),
    campaign: { id: row.campaign_id, name: row.campaign_name },
  }));
  return { items, total: rows[0]?.total ?? 0 };
}

export async function getPiece(
  actorId: number,
  { id, pieceId }: PieceParams,
): Promise<CampaignPieceDetail> {
  await getCampaign(actorId, id);
  return withLatestVersion(pool, await findPiece(pool, id, pieceId));
}

export async function listPieceVersions(
  actorId: number,
  { id, pieceId }: PieceParams,
  query: PieceVersionListQuery,
): Promise<CampaignPieceVersionPage> {
  await getCampaign(actorId, id);
  // Numbers have no gaps, so the latest one is the total.
  const { latestVersion } = await findPiece(pool, id, pieceId);
  const { rows } = await pool.query<VersionSummaryRow>(
    `SELECT ${VERSION_COLUMNS} ${FROM_VERSIONS} AND v.number <= $2
      ORDER BY v.number DESC LIMIT $3 OFFSET $4`,
    [pieceId, latestVersion, query.limit, query.offset],
  );
  return { items: rows.map(presentSummary), total: latestVersion };
}

export async function getPieceVersion(
  actorId: number,
  { id, pieceId }: PieceParams,
  number: number,
): Promise<CampaignPieceVersion> {
  await getCampaign(actorId, id);
  await findPiece(pool, id, pieceId);
  return findVersion(pool, pieceId, number);
}

export async function createPiece(
  actorId: number,
  campaignId: number,
  input: NewPieceInput,
): Promise<CampaignPieceDetail> {
  return withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    const pieceId = await insertPiece(client, actorId, campaignId, input);
    return withLatestVersion(client, await findPiece(client, campaignId, pieceId));
  });
}

export async function insertPiece(
  client: PoolClient,
  actorId: number,
  campaignId: number,
  { name, template, content, design }: NewPieceInput,
): Promise<number> {
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO campaign_pieces (campaign_id, name, template_id) VALUES ($1, $2, $3)
     RETURNING id`,
    [campaignId, name, template.id],
  );
  const { id: pieceId } = rows[0] as { id: number };
  await insertVersion(client, actorId, {
    pieceId,
    number: 1,
    templateId: template.id,
    templateVersion: template.version,
    content,
    design,
  });
  return pieceId;
}

export function assertDesignOf(
  { templateId }: Pick<CampaignPiece, "templateId">,
  design: CampaignDesign | undefined,
): void {
  if ((templateId === CAMPAIGN_DESIGN_TEMPLATE) === (design !== undefined)) return;
  throw new BadRequestError("The design goes with the design template, and only with it", {
    code: ERROR_REASONS.CAMPAIGN_PIECE_DESIGN,
  });
}

export function assertPieceActive(piece: CampaignPiece): void {
  if (piece.status === "archived") {
    throw new ConflictError("Piece is archived", { code: ERROR_REASONS.CAMPAIGN_PIECE_ARCHIVED });
  }
}

function assertCanSave(piece: CampaignPiece, basedOn: number): void {
  assertPieceActive(piece);
  if (piece.latestVersion !== basedOn) {
    throw new ConflictError("The piece has another version since the one being edited", {
      code: ERROR_REASONS.CAMPAIGN_PIECE_CHANGED,
      latestVersion: piece.latestVersion,
    });
  }
}

/** `saved` is false when the content is the latest version's: nothing is written. */
export async function savePieceVersion(
  actorId: number,
  { id: campaignId, pieceId }: PieceParams,
  { basedOn, templateVersion, content, design }: SavePieceVersionInput,
): Promise<{ saved: boolean; piece: CampaignPieceDetail }> {
  return withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    const before = await findPiece(client, campaignId, pieceId);
    assertCanSave(before, basedOn);
    assertDesignOf(before, design);
    const current = await withLatestVersion(client, before);
    if (
      current.version.template.version === templateVersion &&
      isDeepStrictEqual(current.version.content, content) &&
      isDeepStrictEqual(current.version.design, design)
    ) {
      return { saved: false, piece: current };
    }
    const number = basedOn + 1;
    await insertVersion(client, actorId, {
      pieceId,
      number,
      templateId: before.templateId,
      templateVersion,
      content,
      design,
    });
    await client.query("UPDATE campaign_pieces SET latest_version = $2 WHERE id = $1", [
      pieceId,
      number,
    ]);
    const after = await findPiece(client, campaignId, pieceId);
    return { saved: true, piece: await withLatestVersion(client, after) };
  });
}

/** The name labels the piece for the team and is in no version, so it can change without one. */
export async function renamePiece(
  actorId: number,
  { id: campaignId, pieceId }: PieceParams,
  name: string,
): Promise<CampaignPiece> {
  return withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    const before = await findPiece(client, campaignId, pieceId);
    assertPieceActive(before);
    if (before.name === name) return before;
    await client.query("UPDATE campaign_pieces SET name = $2 WHERE id = $1", [pieceId, name]);
    return findPiece(client, campaignId, pieceId);
  });
}

/** Repeating it returns the piece as it is. */
export async function setPieceStatus(
  actorId: number,
  { id: campaignId, pieceId }: PieceParams,
  status: CampaignStatus,
): Promise<CampaignPiece> {
  let canceled: number[] = [];
  const piece = await withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    const before = await findPiece(client, campaignId, pieceId);
    if (before.status === status) return before;
    if (status === "archived") {
      canceled = await cancelPendingRenders(
        client,
        { campaignId, pieceId },
        ERROR_REASONS.CAMPAIGN_PIECE_ARCHIVED,
      );
    }
    await client.query("UPDATE campaign_pieces SET status = $2 WHERE id = $1", [pieceId, status]);
    return findPiece(client, campaignId, pieceId);
  });
  await announceRenders(canceled);
  return piece;
}

const FILES_OF_PIECE = `SELECT r.asset_id FROM campaign_renders r
    JOIN campaign_piece_versions v ON v.id = r.version_id
   WHERE v.piece_id = $1 AND r.asset_id IS NOT NULL`;

/** What an email or a post shows, or another design draws, has to stay. */
async function assertPieceUnused(client: PoolClient, pieceId: number): Promise<void> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM campaign_delivery_items i JOIN campaign_deliveries d ON d.id = i.delivery_id
      WHERE d.status <> 'canceled'
        AND (i.asset_id IN (${FILES_OF_PIECE})
             OR i.version_id IN (SELECT id FROM campaign_piece_versions WHERE piece_id = $1))
     UNION ALL
     SELECT 1 FROM campaign_pieces p
       JOIN campaign_pieces other ON other.campaign_id = p.campaign_id AND other.id <> p.id
       JOIN campaign_piece_versions v ON v.piece_id = other.id
       JOIN campaign_assets a ON a.id IN (${FILES_OF_PIECE})
        AND jsonb_path_exists(v.content, '$.*.images.* ? (@ == $asset)',
                              jsonb_build_object('asset', a.id))
      WHERE p.id = $1
      LIMIT 1`,
    [pieceId],
  );
  if (rowCount) {
    throw new ConflictError("An email, a post or another piece uses this piece", {
      code: ERROR_REASONS.CAMPAIGN_PIECE_IN_USE,
    });
  }
}

/**
 * Its versions, renders and the files made from it go too. The objects go last: if storage fails,
 * the rows stay and deleting can be tried again.
 */
export async function deletePiece(
  actorId: number,
  { id: campaignId, pieceId }: PieceParams,
): Promise<void> {
  await withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    const { status, latestVersion } = await findPiece(client, campaignId, pieceId);
    await assertPieceUnused(client, pieceId);
    const { rows: files } = await client.query<{ id: number; storage_key: string }>(
      `SELECT id, storage_key FROM campaign_assets WHERE id IN (${FILES_OF_PIECE})`,
      [pieceId],
    );
    // Only canceled deliveries are left with them.
    await client.query(
      `DELETE FROM campaign_delivery_items WHERE asset_id IN (${FILES_OF_PIECE})
          OR version_id IN (SELECT id FROM campaign_piece_versions WHERE piece_id = $1)`,
      [pieceId],
    );
    await client.query("DELETE FROM campaign_pieces WHERE id = $1", [pieceId]);
    await client.query("DELETE FROM campaign_assets WHERE id = ANY($1::int[])", [
      files.map(({ id }) => id),
    ]);
    await audit(client, {
      actorId,
      entityType: "campaign_piece",
      entityId: pieceId,
      action: "deleted",
      before: { campaignId, status, version: latestVersion },
    });
    await Promise.all(files.map(({ storage_key }) => deleteObject(storage_key)));
  });
}
