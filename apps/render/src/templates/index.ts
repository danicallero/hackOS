import { sampleTemplate } from "./sample.js";
import type { CampaignTemplate } from "./template.js";

export const TEMPLATES: ReadonlyMap<string, CampaignTemplate> = new Map(
  [sampleTemplate].map((template) => [template.id, template]),
);
