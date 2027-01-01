import { isDeepStrictEqual } from "node:util";
import {
  CAMPAIGN_PUBLIC_FACTS,
  type CampaignFormatId,
  type CampaignPublicFact,
  type CampaignRenderOutput,
} from "@hackos/shared/campaign-render";
import type { CampaignBrandUse } from "@hackos/shared/campaign-template-brand";
import type { CampaignTemplateSpec } from "@hackos/shared/campaign-templates";
import { campaignTemplate } from "@hackos/shared/campaign-templates";
import {
  CAMPAIGN_RENDER_MAX_PENDING,
  type CampaignAsset,
  type CampaignPieceContent,
  type CampaignPieceVersion,
  type CampaignRender,
  type CampaignRenderPage,
  type CampaignRenderStatus,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import type { PoolClient } from "pg";
import { config } from "../../config.js";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit, auditMany } from "../../lib/audit.js";
import { readScopedEdition } from "../../lib/edition.js";
import {
  ConflictError,
  EditionClosedError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../runtime/errors.js";
import { deploymentBrand } from "../brand/deployment.js";
import { brandFontHashes, brandHashes } from "../brand/files.js";
import { AUTHOR_COLUMNS, type AuthorRow, joinAuthor, presentAuthor } from "./author.js";
import { companiesOf, companyLevels, drawnAs, readCompanyLogos } from "./companies.js";
import { assertPieceActive, findPiece, findVersion } from "./pieces.js";
import { unpublishedFields } from "./public-results.js";
import { assertBrandComplete } from "./render-brand.js";
import { assertRenderable, templateOfVersion } from "./render-check.js";
import { announceRenders, cancelPendingRenders } from "./render-state.js";
import type {
  PieceVersionParams,
  RenderListQuery,
  RenderParams,
  RequestRendersInput,
} from "./schemas.js";
import { getCampaign, lockActiveCampaign } from "./service.js";

interface RenderRow extends AuthorRow {
  id: number;
  campaign_id: number;
  piece_id: number;
  number: number;
  template_id: string;
  template_version: number;
  language: Language;
  format: CampaignFormatId;
  output: CampaignRenderOutput;
  status: CampaignRenderStatus;
  progress: number;
  error: string | null;
  asset_id: number | null;
  created_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
}

const FROM_RENDERS = `FROM campaign_renders r
  JOIN campaign_piece_versions v ON v.id = r.version_id ${joinAuthor("r")}
  WHERE r.event_key = current_edition() AND r.campaign_id = $1`;

const SELECT_RENDER = `SELECT r.id, r.campaign_id, v.piece_id, v.number, v.template_id,
    v.template_version, r.language, r.format, r.output, r.status, r.progress, r.error, r.asset_id,
    r.created_at, r.started_at, r.finished_at, ${AUTHOR_COLUMNS} ${FROM_RENDERS}`;

function present(row: RenderRow): CampaignRender {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    pieceId: row.piece_id,
    version: row.number,
    template: { id: row.template_id, version: row.template_version },
    language: row.language,
    format: row.format,
    output: row.output,
    status: row.status,
    progress: row.progress,
    error: row.error,
    assetId: row.asset_id,
    author: presentAuthor(row),
    createdAt: row.created_at.toISOString(),
    startedAt: row.started_at?.toISOString() ?? null,
    finishedAt: row.finished_at?.toISOString() ?? null,
  };
}

export function missingRenderConfig(): string[] {
  return (["RENDER_WORKER_URL", "RENDER_SECRET"] as const).filter((name) => !config[name]);
}

export function assertRenderConfigured(): void {
  const missing = missingRenderConfig();
  if (missing.length === 0) return;
  throw new ServiceUnavailableError(
    `Campaign rendering is not configured (${missing.join(", ")})`,
    {
      code: ERROR_REASONS.CAMPAIGN_RENDER_NOT_CONFIGURED,
      missing,
    },
  );
}

/** Nothing is made or sent in a closed edition, not even by a superadmin, who can write there. */
export async function assertEditionOpen(db: Queryable): Promise<void> {
  const edition = await readScopedEdition(db);
  if (edition?.status === "closed") throw new EditionClosedError(edition.key);
}

type FileKey = Pick<CampaignRender, "language" | "format" | "output">;
/** `companies` is what it shows of each one (`drawnAs`). */
type WantedFile = FileKey & { companies: string[] | null };

const isSame = (a: FileKey, b: FileKey) =>
  a.language === b.language && a.format === b.format && a.output === b.output;

/** One person's requests go one after another, so together they cannot pass the limit. */
async function assertWithinLimit(
  client: PoolClient,
  actorId: number,
  added: number,
): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('campaign_renders'), $1)", [actorId]);
  const { rows } = await client.query<{ pending: number }>(
    `SELECT count(*)::int AS pending FROM campaign_renders
      WHERE created_by = $1 AND status IN ('queued', 'running')`,
    [actorId],
  );
  if ((rows[0]?.pending ?? 0) + added > CAMPAIGN_RENDER_MAX_PENDING) {
    throw new ConflictError("Too many renders pending", {
      code: ERROR_REASONS.CAMPAIGN_RENDER_LIMIT,
      limit: CAMPAIGN_RENDER_MAX_PENDING,
    });
  }
}

async function withCompanies(
  client: Queryable,
  { template, content }: { template: CampaignTemplateSpec; content: CampaignPieceContent },
  files: readonly FileKey[],
): Promise<WantedFile[]> {
  const wanted: WantedFile[] = [];
  for (const file of files) {
    const { [file.language]: variant = { fields: {}, images: {} } } = content;
    const drawn = await companiesOf(client, template, file.format, variant);
    wanted.push({ ...file, companies: drawn?.map(drawnAs) ?? null });
  }
  return wanted;
}

/** #2138: what each file draws, with the levels of its companies, which decide some drawings. */
async function brandUses(
  client: Queryable,
  template: CampaignTemplateSpec,
  { content, design }: Pick<CampaignPieceVersion, "content" | "design">,
  { languages, formats }: Pick<RequestRendersInput, "languages" | "formats">,
): Promise<CampaignBrandUse[]> {
  const uses: CampaignBrandUse[] = [];
  for (const language of languages) {
    const { [language]: variant = { fields: {}, images: {} } } = content;
    for (const format of formats) {
      const companies = await companiesOf(client, template, format, variant);
      const fields = { ...variant.fields, ...companyLevels(template, companies) };
      uses.push({ format, fields, images: Object.keys(variant.images), design });
    }
  }
  return uses;
}

/** Before the campaign is locked, because it reads the files from storage (#2207). */
async function assertLogosReadable(
  actorId: number,
  { id: campaignId, pieceId, number }: PieceVersionParams,
  files: readonly FileKey[],
): Promise<void> {
  await getCampaign(actorId, campaignId);
  await findPiece(pool, campaignId, pieceId);
  const version = await findVersion(pool, pieceId, number);
  const { content } = version;
  const template = templateOfVersion(version);
  for (const { language, format } of files) {
    const { [language]: variant = { fields: {}, images: {} } } = content;
    const companies = await companiesOf(pool, template, format, variant);
    await readCompanyLogos(template, companies ?? []);
  }
}

/**
 * Pending, or finished with a file nobody has archived or deleted and drawn with the brand as it
 * is now (#2138): asking again gives the same.
 */
async function findReusable(
  client: PoolClient,
  campaignId: number,
  versionId: number,
  wanted: readonly WantedFile[],
): Promise<CampaignRender[]> {
  const brand = await deploymentBrand();
  const { rows } = await client.query<RenderRow>(
    `${SELECT_RENDER} AND r.version_id = $2
       AND (r.status IN ('queued', 'running') OR EXISTS (
         SELECT 1 FROM campaign_assets a WHERE a.id = r.asset_id AND a.status = 'active'))
       AND NOT EXISTS (
         SELECT 1 FROM jsonb_to_recordset(r.made_with->'assets') AS used(source text, sha256 text)
          WHERE used.source LIKE 'brand:%'
            AND used.sha256 IS DISTINCT FROM
              ($5::jsonb ->> substr(used.source, length('brand:') + 1)))
       AND COALESCE(r.made_with->'colors', $3::jsonb) = $3::jsonb
       AND (r.made_with IS NULL OR COALESCE(r.made_with->'fonts', '{}') = $4::jsonb)
      ORDER BY r.id DESC`,
    [
      ...[campaignId, versionId],
      ...[brand.colors, brandFontHashes(brand), brandHashes(brand.files.values())].map((own) =>
        JSON.stringify(own),
      ),
    ],
  );
  const { rows: made } = await client.query<{ id: number; companies: string[] | null }>(
    `SELECT id, made_with->'companies' AS companies FROM campaign_renders
      WHERE id = ANY($1::int[]) AND made_with IS NOT NULL`,
    [rows.map(({ id }) => id)],
  );
  const drawnWith = new Map(made.map(({ id, companies }) => [id, companies]));
  return rows.map(present).filter((render) => {
    const file = wanted.find((one) => isSame(one, render));
    const isPending = !drawnWith.has(render.id);
    return isPending || isDeepStrictEqual(drawnWith.get(render.id), file?.companies ?? null);
  });
}

async function insertRenders(
  client: PoolClient,
  actorId: number,
  { campaignId, versionId }: { campaignId: number; versionId: number },
  files: readonly FileKey[],
): Promise<CampaignRender[]> {
  if (files.length === 0) return [];
  await assertWithinLimit(client, actorId, files.length);
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO campaign_renders (campaign_id, version_id, language, format, output, created_by)
     SELECT $1, $2, f.language, f.format, f.output, $3
       FROM unnest($4::text[], $5::text[], $6::text[]) WITH ORDINALITY
         AS f(language, format, output, position)
      ORDER BY f.position RETURNING id`,
    [
      campaignId,
      versionId,
      actorId,
      files.map(({ language }) => language),
      files.map(({ format }) => format),
      files.map(({ output }) => output),
    ],
  );
  const { rows: added } = await client.query<RenderRow>(
    `${SELECT_RENDER} AND r.id = ANY($2::int[]) ORDER BY r.id`,
    [campaignId, rows.map(({ id }) => id)],
  );
  const renders = added.map(present);
  await auditMany(
    client,
    renders.map(({ id, pieceId, version, language, format, output }) => ({
      actorId,
      entityType: "campaign_render",
      entityId: id,
      action: "requested",
      after: { campaignId, pieceId, version, language, format, output },
    })),
  );
  return renders;
}

/**
 * Nothing is rendered here: it only leaves the work in the table for a worker. Every problem is
 * found before the first row is written.
 */
export async function requestRenders(
  actorId: number,
  { id: campaignId, pieceId, number }: PieceVersionParams,
  { languages, formats, outputs }: RequestRendersInput,
): Promise<{ items: CampaignRender[] }> {
  assertRenderConfigured();
  const files: FileKey[] = languages.flatMap((language) =>
    formats.flatMap((format) => outputs.map((output) => ({ language, format, output }))),
  );
  await assertLogosReadable(actorId, { id: campaignId, pieceId, number }, files);
  const { items, added } = await withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    await assertEditionOpen(client);
    assertPieceActive(await findPiece(client, campaignId, pieceId));
    const version = await findVersion(client, pieceId, number);
    const template = templateOfVersion(version);
    await assertRenderable(client, { campaignId, template }, version.content, languages);
    await assertBrandComplete(
      template.id,
      await brandUses(client, template, version, { languages, formats }),
    );
    const wanted = await withCompanies(client, { template, content: version.content }, files);
    const versionId = await versionIdOf(client, pieceId, number);
    const reusable = await findReusable(client, campaignId, versionId, wanted);
    const added = await insertRenders(
      client,
      actorId,
      { campaignId, versionId },
      wanted.filter((file) => !reusable.some((render) => isSame(render, file))),
    );
    const known = [...added, ...reusable];
    return {
      items: wanted.flatMap((file) => known.find((render) => isSame(render, file)) ?? []),
      added,
    };
  });
  await announceRenders(added.map(({ id }) => id));
  return { items };
}

async function versionIdOf(db: Queryable, pieceId: number, number: number): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    "SELECT id FROM campaign_piece_versions WHERE piece_id = $1 AND number = $2",
    [pieceId, number],
  );
  return (rows[0] as { id: number }).id;
}

export async function listRenders(
  actorId: number,
  campaignId: number,
  { pieceId, status, limit, offset }: RenderListQuery,
): Promise<CampaignRenderPage> {
  await getCampaign(actorId, campaignId);
  const matching = `AND ($2::int IS NULL OR v.piece_id = $2) AND ($3::text IS NULL OR r.status = $3)`;
  const filter = [campaignId, pieceId ?? null, status ?? null];
  const { rows } = await pool.query<RenderRow>(
    `${SELECT_RENDER} ${matching} ORDER BY r.id DESC LIMIT $4 OFFSET $5`,
    [...filter, limit, offset],
  );
  const { rows: counted } = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total ${FROM_RENDERS} ${matching}`,
    filter,
  );
  return { items: rows.map(present), total: counted[0]?.total ?? 0 };
}

async function findRender(
  db: Queryable,
  { id: campaignId, renderId }: RenderParams,
): Promise<CampaignRender> {
  const { rows } = await db.query<RenderRow>(`${SELECT_RENDER} AND r.id = $2`, [
    campaignId,
    renderId,
  ]);
  if (!rows[0]) {
    throw new NotFoundError("Render not found", { code: ERROR_REASONS.CAMPAIGN_RENDER_NOT_FOUND });
  }
  return present(rows[0]);
}

export async function getRender(actorId: number, params: RenderParams): Promise<CampaignRender> {
  await getCampaign(actorId, params.id);
  return findRender(pool, params);
}

/** The worker finds out when it renews its lease, and cuts the render within two seconds. */
export async function cancelRender(actorId: number, params: RenderParams): Promise<CampaignRender> {
  const { id: campaignId, renderId } = params;
  let canceled: number[] = [];
  const render = await withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    const before = await findRender(client, params);
    if (before.status === "canceled") return before;
    canceled = await cancelPendingRenders(client, { campaignId, renderId }, null);
    if (canceled.length === 0) {
      throw new ConflictError("The render has already finished", {
        code: ERROR_REASONS.CAMPAIGN_RENDER_FINISHED,
      });
    }
    await audit(client, {
      actorId,
      entityType: "campaign_render",
      entityId: renderId,
      action: "canceled",
      before: { status: before.status },
      after: { campaignId, pieceId: before.pieceId, status: "canceled" },
    });
    return findRender(client, params);
  });
  await announceRenders(canceled);
  return render;
}

/**
 * H60, H18: what a file tells that is not public now, which can change after it was made. Every
 * fact when its render or its template no longer exist, because nobody can tell what it shows.
 */
export async function unpublishedFactsOf(
  db: Queryable,
  { id, origin }: Pick<CampaignAsset, "id" | "origin">,
): Promise<CampaignPublicFact[]> {
  if (origin !== "generated") return [];
  const { rows } = await db.query<{
    template_id: string;
    language: Language;
    content: CampaignPieceContent;
  }>(
    `SELECT v.template_id, r.language, v.content FROM campaign_renders r
       JOIN campaign_piece_versions v ON v.id = r.version_id WHERE r.asset_id = $1`,
    [id],
  );
  const [made] = rows;
  const template = made && campaignTemplate(made.template_id);
  if (!template) return [...CAMPAIGN_PUBLIC_FACTS];
  const hidden = await unpublishedFields(db, template, made.content[made.language]?.fields ?? {});
  return [...new Set(hidden.map(({ fact }) => fact))];
}

/** A result can be downloaded before it is public; a name its owner hides, never (H18). */
export async function assertNamesPublic(asset: CampaignAsset): Promise<void> {
  if ((await unpublishedFactsOf(pool, asset)).includes("member-names")) {
    throw new ConflictError("The file shows a name that is not public now", {
      code: ERROR_REASONS.CAMPAIGN_NAME_NOT_PUBLIC,
    });
  }
}
