import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormat,
} from "@hackos/shared/campaign-render";
import { expect } from "vitest";
import type { Box } from "../src/blocks/poster.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { type BrandAsset, BrandStage } from "../src/brand/library.js";
import type { CampaignTemplate } from "../src/templates/template.js";
import { standInFiles } from "./stand-in-art.js";

/** The six formats and the shape of a link preview, which the layouts never name. */
export const FORMATS: [string, CampaignFormat][] = [
  ...CAMPAIGN_FORMAT_IDS.map((id): [string, CampaignFormat] => [id, CAMPAIGN_FORMATS[id]]),
  ["1200 × 627", { width: 1200, height: 627, safe: { top: 40, right: 60, bottom: 40, left: 60 } }],
];

export const casesOf = (inputs: Record<string, Record<string, string>>) =>
  FORMATS.flatMap(([name, format]) =>
    Object.entries(inputs).map(([text, input]) => ({ name, format, text, input })),
  );

/** Every free text at its maximum length, in the widest letter. */
export const widest = ({ fieldMaxLength }: CampaignTemplate) =>
  Object.fromEntries(
    Object.entries(fieldMaxLength ?? {}).map(([name, max]) => [name, "W".repeat(max)]),
  );

export function composeWith(
  template: CampaignTemplate,
  fields: Record<string, string>,
  format: CampaignFormat = CAMPAIGN_FORMATS.screen,
  images: Record<string, BrandAsset> = {},
) {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", files: standInFiles("/brand") });
  const html = template.compose({
    formatId: "screen",
    format,
    locale: "gl",
    fields,
    images,
    brand,
  });
  return { html, brand };
}

export const inside = (box: Box, area: Box) =>
  box.left >= area.left - 0.5 &&
  box.top >= area.top - 0.5 &&
  box.left + box.width <= area.left + area.width + 0.5 &&
  box.top + box.height <= area.top + area.height + 0.5;

const overlap = (a: Box, b: Box) =>
  a.left < b.left + b.width - 0.5 &&
  b.left < a.left + a.width - 0.5 &&
  a.top < b.top + b.height - 0.5 &&
  b.top < a.top + a.height - 0.5;

export function expectApart(blocks: Record<string, Box>) {
  const drawn = Object.entries(blocks).filter(([, box]) => box.width > 0 && box.height > 0);
  for (const [index, [name, box]] of drawn.entries()) {
    for (const [other, second] of drawn.slice(index + 1)) {
      expect(overlap(box, second), `${name} and ${other}`).toBe(false);
    }
  }
}

export function expectLoadedWeights(html: string) {
  const loaded = new Set([...html.matchAll(/font-weight: (\d00); src/g)].map((match) => match[1]));
  const asked = [...html.matchAll(/font(?:: |-weight: )(\d00)[ ;]/g)].map((match) => match[1]);
  expect(asked.length).toBeGreaterThan(5);
  for (const weight of asked) expect(loaded).toContain(weight);
}
