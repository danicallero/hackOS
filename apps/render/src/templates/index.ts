import { announcementTemplate } from "./announcement.js";
import { brandSheetTemplate } from "./brand-sheet.js";
import { noticeTemplate } from "./notice.js";
import { sampleTemplate } from "./sample.js";
import { sponsorTemplate } from "./sponsor.js";
import type { CampaignTemplate } from "./template.js";
import { winnersTemplate } from "./winners.js";

export const TEMPLATES: ReadonlyMap<string, CampaignTemplate> = new Map(
  [
    sampleTemplate,
    brandSheetTemplate,
    announcementTemplate,
    sponsorTemplate,
    noticeTemplate,
    winnersTemplate,
  ].map((template) => [template.id, template]),
);
