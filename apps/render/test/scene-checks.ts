import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormat,
} from "@hackos/shared/campaign-render";
import { expect } from "vitest";
import type { Box } from "../src/blocks/poster.js";
import type { Fitted } from "../src/blocks/scene.js";
import { type MeasuredFont, textWidth, wrappedLines } from "../src/blocks/text-fit.js";
import type { CampaignTemplate } from "../src/templates/template.js";

const LINK_PREVIEW: CampaignFormat = {
  width: 1200,
  height: 627,
  safe: { top: 40, right: 60, bottom: 40, left: 60 },
};

/** The six formats and the 1.91:1 link preview, whose layout must not depend on its id. */
export const FORMATS: [string, CampaignFormat][] = [
  ...CAMPAIGN_FORMAT_IDS.map((id): [string, CampaignFormat] => [id, CAMPAIGN_FORMATS[id]]),
  ["1200 × 627", LINK_PREVIEW],
];

/** Every field at its maximum length in the widest letter, with no space to wrap at. */
export const widest = ({ fieldMaxLength = {} }: CampaignTemplate): Record<string, string> =>
  Object.fromEntries(Object.entries(fieldMaxLength).map(([name, max]) => [name, "W".repeat(max)]));

export const inside = (box: Box, area: Box) =>
  box.left >= area.left - 0.5 &&
  box.top >= area.top - 0.5 &&
  box.left + box.width <= area.left + area.width + 0.5 &&
  box.top + box.height <= area.top + area.height + 0.5;

export const overlap = (a: Box, b: Box) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

export function expectApart(blocks: Record<string, Box>, safe: Box) {
  const drawn = Object.entries(blocks);
  for (const [index, [name, box]] of drawn.entries()) {
    expect(inside(box, safe), name).toBe(true);
    for (const [other, second] of drawn.slice(index + 1)) {
      expect(overlap(box, second), `${name} and ${other}`).toBe(false);
    }
  }
}

/** No word is wider than the text's room, and it takes the lines it says. */
export function expectFits(font: MeasuredFont, fitted: Fitted, most = Number.POSITIVE_INFINITY) {
  const { text, size, width, lines } = fitted;
  if (!text) return;
  expect(size).toBeGreaterThan(1);
  for (const word of text.split(/\s+/)) {
    expect(textWidth(font, word) * size, word).toBeLessThanOrEqual(width);
  }
  expect(wrappedLines(font, text, { size, room: width })).toBe(lines);
  expect(lines).toBeLessThanOrEqual(most);
}

export const fontSize = (html: string, id: string) =>
  Number(new RegExp(`id="${id}"[^>]*font-size:(\\d+)px`).exec(html)?.[1]);

/** The font weights the CSS asks for and the library does not load. */
export function unloadedWeights(html: string): string[] {
  const loaded = new Set([...html.matchAll(/font-weight: (\d00); src/g)].map((match) => match[1]));
  const asked = [...html.matchAll(/font(?:: |-weight: )(\d00)[ ;]/g)].map((match) => match[1]!);
  expect(asked.length).toBeGreaterThan(8);
  return asked.filter((weight) => !loaded.has(weight));
}

/** When each leaving motion ends, in seconds. */
export function endsOfMotion(html: string): number[] {
  const ends = [
    ...html.matchAll(/(\d+)ms (?:linear|cubic-bezier\([^)]*\)) ([\d.]+)s forwards/g),
  ].map(([, length, start]) => Number(length) / 1000 + Number(start));
  expect(ends.length).toBeGreaterThan(2);
  return ends;
}
