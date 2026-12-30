import type { CampaignTemplateId } from "@hackos/shared/campaign-templates";
import { activityTemplate } from "./activity.js";
import { announcementTemplate } from "./announcement.js";
import { brandSheetTemplate } from "./brand-sheet.js";
import { countdownTemplate } from "./countdown.js";
import { designTemplate } from "./design.js";
import { informationTemplate } from "./information.js";
import { mealTemplate } from "./meal.js";
import { noticeTemplate } from "./notice.js";
import { placesLeftTemplate } from "./places-left.js";
import { sampleTemplate } from "./sample.js";
import { sponsorTemplate } from "./sponsor.js";
import { sponsorsTemplate } from "./sponsors.js";
import type { CampaignTemplate } from "./template.js";
import { winnersTemplate } from "./winners.js";

const byId = {
  sample: sampleTemplate,
  "brand-sheet": brandSheetTemplate,
  announcement: announcementTemplate,
  sponsor: sponsorTemplate,
  sponsors: sponsorsTemplate,
  notice: noticeTemplate,
  winners: winnersTemplate,
  information: informationTemplate,
  activity: activityTemplate,
  countdown: countdownTemplate,
  design: designTemplate,
  meal: mealTemplate,
  "places-left": placesLeftTemplate,
} satisfies Record<CampaignTemplateId, CampaignTemplate>;

export const TEMPLATES: ReadonlyMap<string, CampaignTemplate> = new Map(Object.entries(byId));
