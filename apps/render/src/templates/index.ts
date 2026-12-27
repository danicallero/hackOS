import { activityTemplate } from "./activity.js";
import { announcementTemplate } from "./announcement.js";
import { brandSheetTemplate } from "./brand-sheet.js";
import { countdownTemplate } from "./countdown.js";
import { informationTemplate } from "./information.js";
import { mealTemplate } from "./meal.js";
import { noticeTemplate } from "./notice.js";
import { placesLeftTemplate } from "./places-left.js";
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
    informationTemplate,
    activityTemplate,
    countdownTemplate,
    mealTemplate,
    placesLeftTemplate,
  ].map((template) => [template.id, template]),
);
