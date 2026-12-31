import type { CampaignFormatId } from "@hackos/shared/campaign-render";
import type {
  CampaignDelivery,
  CampaignDeliveryDetail,
  CampaignDeliveryItem,
  CampaignDeliveryProblem,
  CampaignStatus,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import type { PoolClient } from "pg";
import type { Queryable } from "../../db/pool.js";
import { NotFoundError } from "../../runtime/errors.js";
import { findAssets } from "./assets.js";
import { audienceProblem } from "./audience.js";
import { showsHiddenCompany } from "./companies.js";
import { deliveryNotSocial, postProblems } from "./delivery-posts.js";
import { worksInEmail } from "./email-images.js";
import { type EmailSource, emailProblems } from "./email-render.js";
import { unpublishedFactsOf } from "./renders.js";
import type { DeliveryItemInput } from "./schemas.js";
import type { ChannelsNow } from "./social/channels.js";

type OfDelivery = Pick<CampaignDelivery, "id" | "campaignId" | "kind">;

interface ItemRow {
  asset_id: number;
  alt_text: string | null;
  piece_id: number | null;
  piece_name: string;
  piece_status: CampaignStatus;
  number: number;
  language: Language;
  format: CampaignFormatId;
}

function sourceOf(row: ItemRow): CampaignDeliveryItem["source"] {
  if (row.piece_id === null) return null;
  return {
    pieceId: row.piece_id,
    pieceName: row.piece_name,
    pieceStatus: row.piece_status,
    version: row.number,
    language: row.language,
    format: row.format,
  };
}

/** `source` comes only from a render that made that file from the pinned version. */
export async function readItems(
  db: Queryable,
  { id, campaignId }: OfDelivery,
): Promise<CampaignDeliveryItem[]> {
  const { rows } = await db.query<ItemRow>(
    `SELECT i.asset_id, i.alt_text, p.id AS piece_id, p.name AS piece_name, p.status AS piece_status,
            v.number, r.language, r.format
       FROM campaign_delivery_items i
       LEFT JOIN campaign_renders r ON r.asset_id = i.asset_id AND r.version_id = i.version_id
       LEFT JOIN campaign_piece_versions v ON v.id = r.version_id
       LEFT JOIN campaign_pieces p ON p.id = v.piece_id
      WHERE i.delivery_id = $1 ORDER BY i.position`,
    [id],
  );
  const files = await findAssets(
    db,
    campaignId,
    rows.map((row) => row.asset_id),
  );
  const assets = new Map(files.map(({ asset }) => [asset.id, asset]));
  return rows.flatMap((row) => {
    const asset = assets.get(row.asset_id);
    if (!asset) return [];
    const { alt_text: altText } = row;
    return [{ asset, source: sourceOf(row), ...(altText && { altText }) }];
  });
}

/** The version of a rendered file comes from its render, so nobody can pin another one. */
export async function insertItems(
  client: PoolClient,
  { id, campaignId, kind }: OfDelivery,
  items: readonly DeliveryItemInput[],
): Promise<void> {
  if (kind !== "social" && items.some(({ altText }) => altText)) throw deliveryNotSocial();
  const { rowCount } = await client.query(
    `INSERT INTO campaign_delivery_items (delivery_id, campaign_id, position, asset_id, version_id, alt_text)
     SELECT $1, a.campaign_id, chosen.position, a.id, r.version_id, chosen.alt_text
       FROM unnest($3::int[], $4::text[]) WITH ORDINALITY AS chosen(asset_id, alt_text, position)
       JOIN campaign_assets a ON a.id = chosen.asset_id AND a.campaign_id = $2
       LEFT JOIN campaign_renders r ON r.asset_id = a.id`,
    [id, campaignId, items.map(({ assetId }) => assetId), items.map(({ altText }) => altText)],
  );
  if (rowCount !== items.length) {
    throw new NotFoundError("File not found", { code: ERROR_REASONS.CAMPAIGN_ASSET_NOT_FOUND });
  }
}

const HIDDEN = { "member-names": "name_not_public", winners: "result_not_public" } as const;

async function problemsOfItem(
  db: Queryable,
  { asset, source }: CampaignDeliveryItem,
): Promise<CampaignDeliveryProblem["reason"][]> {
  if (asset.origin === "generated" && !source) return ["source_unknown"];
  const reasons: CampaignDeliveryProblem["reason"][] = [];
  if (asset.mayCarryLocation) reasons.push("may_carry_location");
  if (asset.status === "archived") reasons.push("file_archived");
  if (source?.pieceStatus === "archived") reasons.push("piece_archived");
  for (const fact of await unpublishedFactsOf(db, asset)) reasons.push(HIDDEN[fact]);
  if (await showsHiddenCompany(db, asset)) reasons.push("company_not_public");
  return reasons;
}

interface DeliveryContent
  extends EmailSource,
    OfDelivery,
    Pick<CampaignDeliveryDetail, "audience" | "post" | "companyReviews"> {
  items: readonly CampaignDeliveryItem[];
}

/** Everything that stops this content from going out now, in one go. */
export async function deliveryProblems(
  db: Queryable,
  content: DeliveryContent,
  channels: ChannelsNow | null,
): Promise<CampaignDeliveryProblem[]> {
  const { kind, items, email, campaignId, audience = null } = content;
  if (kind === "email" && Object.keys(email ?? items).length === 0) {
    return [{ assetId: null, reason: "empty" }];
  }
  const problems =
    kind === "social" ? await postProblems(db, content, channels) : emailProblems(content);
  const unready = email && (await audienceProblem(db, campaignId, audience));
  if (unready) problems.push({ assetId: null, reason: unready });
  if (content.companyReviews?.some(({ status }) => status !== "approved")) {
    problems.push({ assetId: null, reason: "company_review_pending" });
  }
  for (const item of items) {
    const reasons = await problemsOfItem(db, item);
    if (email && !worksInEmail(item.asset)) reasons.push("unsupported_in_email");
    problems.push(...reasons.map((reason) => ({ assetId: item.asset.id, reason })));
  }
  return problems;
}
