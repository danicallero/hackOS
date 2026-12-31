import { offersPlaceLink } from "@hackos/shared/campaign-audience";
import type { CampaignEmailPreview } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import { pool } from "../../db/pool.js";
import { NotFoundError } from "../../runtime/errors.js";
import { findAssets } from "./assets.js";
import { readScope } from "./audience.js";
import { getDelivery } from "./deliveries.js";
import { deliveryNotEmail } from "./delivery-errors.js";
import { type EmailSource, emailFor, emailImages } from "./email-render.js";
import { samplePlaceLink } from "./place-link.js";
import { placeReminderEmail } from "./place-reminder.js";
import type { DeliveryParams, PreviewEmailInput } from "./schemas.js";

async function chosenItems(
  campaignId: number,
  items: NonNullable<PreviewEmailInput["items"]>,
): Promise<EmailSource["items"]> {
  const assetIds = items.map(({ assetId }) => assetId);
  const files = await findAssets(pool, campaignId, assetIds);
  return assetIds.map((id) => {
    const file = files.find(({ asset }) => asset.id === id);
    if (file) return { asset: file.asset };
    throw new NotFoundError("File not found", { code: ERROR_REASONS.CAMPAIGN_ASSET_NOT_FOUND });
  });
}

/** Saves nothing. What is not given is what the delivery has. */
export async function previewEmail(
  actorId: number,
  params: DeliveryParams,
  { language, content, items, placeLink }: PreviewEmailInput,
): Promise<CampaignEmailPreview> {
  const delivery = await getDelivery(actorId, params);
  if (delivery.kind !== "email") throw deliveryNotEmail();
  const source: EmailSource = {
    id: delivery.id,
    items: items ? await chosenItems(params.id, items) : delivery.items,
    email: content ? { [language]: content } : delivery.email,
  };
  const { eventKey } = await readScope(pool, params.id);
  const isOffered = placeLink ?? offersPlaceLink(delivery.audience ?? null);
  const placeUrl = await samplePlaceLink(pool, eventKey, isOffered);
  return { ...emailFor(source, language, { placeUrl }), images: emailImages(source) };
}

/** #1420: what a new email that starts from the place reminder says, before creating it. */
export async function previewPlaceReminder(language: Language): Promise<CampaignEmailPreview> {
  const { rows } = await pool.query<{ key: string }>("SELECT current_edition() AS key");
  const [edition] = rows;
  if (!edition) throw new NotFoundError("No edition");
  const source: EmailSource = { id: 0, items: [], email: await placeReminderEmail(pool) };
  const placeUrl = await samplePlaceLink(pool, edition.key, true);
  return { ...emailFor(source, language, { placeUrl }), images: [] };
}
