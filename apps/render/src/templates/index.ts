import type { CampaignTemplateId } from "@hackos/shared/campaign-templates";
import { announcementTemplate } from "./announcement.js";
import { brandSheetTemplate } from "./brand-sheet.js";
import { noticeTemplate } from "./notice.js";
import { sampleTemplate } from "./sample.js";
import { sponsorTemplate } from "./sponsor.js";
import type { CampaignTemplate } from "./template.js";
import { winnersTemplate } from "./winners.js";

const byId = {
  sample: sampleTemplate,
  "brand-sheet": brandSheetTemplate,
  announcement: announcementTemplate,
  sponsor: sponsorTemplate,
  notice: noticeTemplate,
  winners: winnersTemplate,
} satisfies Record<CampaignTemplateId, CampaignTemplate>;

export const TEMPLATES: ReadonlyMap<string, CampaignTemplate> = new Map(Object.entries(byId));
