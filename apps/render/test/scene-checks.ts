import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormat,
} from "@hackos/shared/campaign-render";
import { expect } from "vitest";
import type { Fitted } from "../src/blocks/scene.js";
import { type MeasuredFont, textWidth, wrappedLines } from "../src/blocks/text-fit.js";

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

/** `shown` is every text as the page must carry it; the pieces of these tests are in Galician. */
export function expectEscaped(html: string, shown: string[]) {
  expect(html).toContain('<html lang="gl">');
  for (const text of shown) expect(html).toContain(text);
  expect(html).not.toContain("<script");
}
