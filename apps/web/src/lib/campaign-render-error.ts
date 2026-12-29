import { brandSlot } from "@hackos/shared/brand";
import type { CampaignCompanyProblem } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { ApiError } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { brandSlotName } from "@/lib/brand-slot-name";
import type { Translate } from "@/lib/i18n";

/** As many as a sequence has; an edition without a brand would fill the screen with names. */
const MAX_NAMED = 9;

export const isCompanyLogoError = (error: unknown): boolean =>
  apiErrorReason(error) === ERROR_REASONS.CAMPAIGN_COMPANY_LOGO;

/** #2207: the companies whose logo stops a piece. */
export const companyLogoProblems = (error: unknown): CampaignCompanyProblem[] =>
  isCompanyLogoError(error)
    ? (((error as ApiError).details as { companies?: CampaignCompanyProblem[] }).companies ?? [])
    : [];

/** Why a piece cannot be drawn, with the names of what its edition lacks (#2138, #2207). */
export function campaignRenderErrorText(error: unknown, t: Translate, fallback: string): string {
  if (apiErrorReason(error) === ERROR_REASONS.CAMPAIGN_BRAND_MISSING) {
    const { slots = [] } = (error as ApiError).details as { slots?: string[] };
    const known = slots.map((slot) => brandSlot(slot)).filter((slot) => slot !== null);
    if (known.length > 0 && known.length <= MAX_NAMED) {
      const names = known.map((slot) => brandSlotName(slot, t)).join(", ");
      return t("campaignBrandMissing", { names });
    }
  }
  const companies = companyLogoProblems(error);
  if (companies.length > 0) {
    const names = companies.map(({ name }) => name).join(", ");
    const isMissing = companies.some(({ reason }) => reason === "missing");
    return t(isMissing ? "campaignCompanyLogo" : "campaignCompanyLogoUnreadable", { names });
  }
  if (apiErrorReason(error) === ERROR_REASONS.CAMPAIGN_COMPANY_LIMIT) {
    const { limit } = (error as ApiError).details as { limit?: number };
    if (limit) return t("campaignCompanyLimit", { limit });
  }
  return apiErrorText(error, t, fallback);
}
