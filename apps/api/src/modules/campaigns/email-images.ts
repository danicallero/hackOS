import { createHmac, timingSafeEqual } from "node:crypto";
import type { CampaignAsset } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { withoutTrailingSlashes } from "@hackos/shared/url";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { NotFoundError } from "../../runtime/errors.js";
import { getRequestContext, runWithRequestContext } from "../../runtime/request-context.js";
import { findAsset, type StoredAsset } from "./assets.js";
import { showsHiddenCompany } from "./companies.js";
import { unpublishedFactsOf } from "./renders.js";

/** Outlook for Windows shows neither WebP nor video. */
const EXTENSIONS = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
]);

export const worksInEmail = ({ mimeType }: CampaignAsset) => EXTENSIONS.has(mimeType);

/** The name somebody gave the file is internal. */
export const emailImageName = ({ mimeType }: CampaignAsset) => `image.${EXTENSIONS.get(mimeType)}`;

/** Its key is derived for this purpose alone, so no other token passes as one. */
function signature(image: string): Buffer {
  const key = createHmac("sha256", config.BETTER_AUTH_SECRET)
    .update("hackos:campaign-email-image:v1")
    .digest();
  return createHmac("sha256", key).update(image).digest();
}

/**
 * #1420: the address a mail client, which has no session, loads an image from. It is the same for
 * everyone who receives the email, so it cannot tell who opened it.
 */
export function emailImageUrl(deliveryId: number, assetId: number): string {
  const image = `${deliveryId}.${assetId}`;
  const token = `${image}.${signature(image).toString("base64url")}`;
  return `${withoutTrailingSlashes(config.BETTER_AUTH_URL)}/api/public/campaign-images/${token}`;
}

interface ImageOfEmail {
  deliveryId: number;
  assetId: number;
}

function readToken(token: string): ImageOfEmail | null {
  const [deliveryId = "", assetId = "", mac = ""] = token.split(".");
  const actual = Buffer.from(mac, "base64url");
  const expected = signature(`${deliveryId}.${assetId}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return { deliveryId: Number(deliveryId), assetId: Number(assetId) };
}

/**
 * The signature only names the image. What lets it out is that an approved email pins it now, and
 * that all it shows is public now (H18, H60), except a result the approver let out. An email is opened long after it was sent, so an
 * archived campaign or file and a closed edition do not stop it; withdrawing the approval does.
 * Every refusal is the same, so none tells whether a hidden result exists.
 */
export async function findEmailImage(token: string): Promise<StoredAsset> {
  const image = readToken(token);
  const found = image && (await publicImage(image));
  if (!found) {
    throw new NotFoundError("Image not found", { code: ERROR_REASONS.CAMPAIGN_ASSET_NOT_FOUND });
  }
  return found;
}

async function publicImage({ deliveryId, assetId }: ImageOfEmail): Promise<StoredAsset | null> {
  const { rows } = await pool.query<{
    event_key: string;
    campaign_id: number;
    approved_unpublished_result: boolean;
    approved_hidden_company: boolean;
  }>(
    // Of any edition: a mail client cannot say which one it wants.
    `SELECT d.event_key, d.campaign_id, d.approved_unpublished_result, d.approved_hidden_company
       FROM campaign_deliveries d
       JOIN campaign_delivery_items i ON i.delivery_id = d.id
      WHERE d.id = $1 AND i.asset_id = $2 AND d.kind = 'email' AND d.status = 'approved'`,
    [deliveryId, assetId],
  );
  const [pinned] = rows;
  if (!pinned) return null;
  return runWithRequestContext({ ...getRequestContext(), edition: pinned.event_key }, async () => {
    const { asset, storageKey } = await findAsset(pool, { id: pinned.campaign_id, assetId });
    const isHidden =
      (await unpublishedFactsOf(pool, asset)).some(
        (fact) => fact !== "winners" || !pinned.approved_unpublished_result,
      ) ||
      (!pinned.approved_hidden_company && (await showsHiddenCompany(pool, asset)));
    if (!worksInEmail(asset) || isHidden) return null;
    return { storageKey, asset: { ...asset, fileName: emailImageName(asset) } };
  });
}
