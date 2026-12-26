import { announcementTemplate } from "./announcement.js";
import { brandSheetTemplate } from "./brand-sheet.js";
import { informationTemplate } from "./information.js";
import { sampleTemplate } from "./sample.js";
import { sponsorTemplate } from "./sponsor.js";
import type { CampaignTemplate } from "./template.js";

export const TEMPLATES: ReadonlyMap<string, CampaignTemplate> = new Map(
  [
    sampleTemplate,
    brandSheetTemplate,
    announcementTemplate,
    sponsorTemplate,
    informationTemplate,
  ].map((template) => [template.id, template]),
);
