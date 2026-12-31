import { type CampaignBrandUse, campaignBrandSlots } from "@hackos/shared/campaign-template-brand";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { ConflictError } from "../../runtime/errors.js";
import { emptyBrandSlots } from "../brand/files.js";

/** #2138: nothing takes the place of a file the brand lacks. */
export async function assertBrandComplete(
  templateId: string,
  pieces: readonly CampaignBrandUse[],
): Promise<void> {
  const used = new Set(pieces.flatMap((piece) => campaignBrandSlots(templateId, piece)));
  const slots = await emptyBrandSlots([...used]);
  if (slots.length === 0) return;
  throw new ConflictError("The brand lacks files this piece uses", {
    code: ERROR_REASONS.CAMPAIGN_BRAND_MISSING,
    slots,
  });
}
