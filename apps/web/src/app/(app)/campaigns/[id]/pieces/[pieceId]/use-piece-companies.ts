"use client";

import {
  type CampaignTemplateSpec,
  campaignCompanyImages,
  chosenCampaignCompanies,
  takesCampaignCompanies,
} from "@hackos/shared/campaign-templates";
import type { CampaignCompany, CampaignPieceVariant } from "@hackos/shared/campaigns";
import { useServerResource } from "@/hooks/use-server-resource";
import { CAMPAIGN_COMPANIES_KEY, fetchCampaignCompanies } from "@/lib/campaign-pieces";

/** Hidden ones too: their author can choose them to prepare the reveal (H45). */
const companiesFor = (
  { companies: place }: CampaignTemplateSpec,
  all: readonly CampaignCompany[],
) => all.filter(({ kind }) => place?.kinds.includes(kind));

/** #2207: the companies a template can take its logos from, in the order they are drawn. */
export function usePieceCompanies(template: CampaignTemplateSpec | null) {
  const enabled = template?.companies !== undefined;
  const { data, error, loading, reload } = useServerResource(
    CAMPAIGN_COMPANIES_KEY,
    fetchCampaignCompanies,
    { enabled },
  );
  const companies = template && data && companiesFor(template, data.items);
  return { companies, error, loading, reload };
}

/**
 * The images nobody has to upload because a company fills them. All of them when the companies are
 * not known, so that the API is who says what is missing.
 */
export function imagesOfPieceCompanies(
  template: CampaignTemplateSpec,
  variant: CampaignPieceVariant,
  companies: readonly CampaignCompany[] | null,
): readonly string[] {
  if (!takesCampaignCompanies(template, variant)) return [];
  const images = campaignCompanyImages(template);
  return companies
    ? images.slice(0, chosenCampaignCompanies(template, variant.companies, companies).length)
    : images;
}
