"use client";

import {
  type CampaignTemplateSpec,
  campaignCompanyImages,
  chosenCampaignCompanies,
  takesCampaignCompanies,
} from "@hackos/shared/campaign-templates";
import type { CampaignPieceVariant } from "@hackos/shared/campaigns";
import type { PublicSponsor } from "@/components/public/public-types";
import { useServerResource } from "@/hooks/use-server-resource";
import { fetchPublicSponsors, PUBLIC_SPONSORS_KEY } from "@/lib/public-content";

/** #2207: the visible companies a template can take its logos from, in the order they are drawn. */
export function usePieceCompanies(template: CampaignTemplateSpec | null) {
  const enabled = template?.companies !== undefined;
  const { data, error, loading, reload } = useServerResource(
    PUBLIC_SPONSORS_KEY,
    fetchPublicSponsors<PublicSponsor>,
    { enabled },
  );
  const companies = template && data && chosenCampaignCompanies(template, undefined, data.items);
  return { companies, error, loading, reload };
}

/**
 * The images nobody has to upload because a company fills them. All of them when the companies are
 * not known, so that the API is who says what is missing.
 */
export function imagesOfPieceCompanies(
  template: CampaignTemplateSpec,
  variant: CampaignPieceVariant,
  companies: readonly PublicSponsor[] | null,
): readonly string[] {
  if (!takesCampaignCompanies(template, variant)) return [];
  const images = campaignCompanyImages(template);
  return companies
    ? images.slice(0, chosenCampaignCompanies(template, variant.companies, companies).length)
    : images;
}
