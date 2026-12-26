import { announcementTemplate } from "./announcement.js";
import { brandSheetTemplate } from "./brand-sheet.js";
import { placesLeftTemplate } from "./places-left.js";
import { sampleTemplate } from "./sample.js";
import type { CampaignTemplate } from "./template.js";

export const TEMPLATES: ReadonlyMap<string, CampaignTemplate> = new Map(
  [sampleTemplate, brandSheetTemplate, announcementTemplate, placesLeftTemplate].map((template) => [
    template.id,
    template,
  ]),
);
