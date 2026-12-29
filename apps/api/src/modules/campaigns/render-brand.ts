import { type CampaignBrandUse, campaignBrandSlots } from "@hackos/shared/campaign-template-brand";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Queryable } from "../../db/pool.js";
import { ConflictError } from "../../runtime/errors.js";
import { emptyBrandSlots } from "../brand/files.js";

/** #2138: a piece is drawn with the files of its edition, and nothing takes the place of one. */
export async function assertBrandComplete(
  db: Queryable,
  templateId: string,
  pieces: readonly CampaignBrandUse[],
): Promise<void> {
  const used = new Set(pieces.flatMap((piece) => campaignBrandSlots(templateId, piece)));
  const slots = await emptyBrandSlots(db, [...used]);
  if (slots.length === 0) return;
  throw new ConflictError("The edition's brand lacks files this piece uses", {
    code: ERROR_REASONS.CAMPAIGN_BRAND_MISSING,
    slots,
  });
}
