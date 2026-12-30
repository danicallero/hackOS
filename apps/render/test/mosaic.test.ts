import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormat,
} from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { Box } from "../src/blocks/poster.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { mosaicLayout, mosaicTemplate } from "../src/templates/mosaic.js";
import { inside, overlap } from "./layout-checks.js";
import { composeWith } from "./pieces.js";
import { expectFits, FORMATS } from "./scene-checks.js";

const HEADLINES = [
  undefined,
  "Vémonos",
  "Vémonos en febreiro na Facultade de Info",
  "W".repeat(40),
];
const CASES = FORMATS.flatMap(([name, format]) =>
  HEADLINES.map((headline) => ({ name, format, headline })),
);
const safeOf = ({ width, height, safe }: CampaignFormat): Box => ({
  left: safe.left,
  top: safe.top,
  width: width - safe.left - safe.right,
  height: height - safe.top - safe.bottom,
});
const areaOf = ({ width, height }: Box) => width * height;
const touch = (a: Box, b: Box) => {
  const across = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const down = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return (across === 0 && down > 1) || (down === 0 && across > 1);
};

// #1420: the wall of flat Emilias.
describe("mosaic template", () => {
  it.each(CASES)("covers $name without gaps and keeps its words safe with $headline", ({
    format,
    headline,
  }) => {
    const layout = mosaicLayout(format, headline);
    const all = [
      ...layout.tiles.map(({ box }) => box),
      layout.logo.tile,
      ...(layout.headline ? [layout.headline.tile] : []),
    ];
    for (const [index, box] of all.entries()) {
      for (const other of all.slice(index + 1)) expect(overlap(box, other)).toBe(false);
    }
    const covered = all.reduce((sum, box) => sum + areaOf(box), 0);
    expect(covered).toBe(format.width * format.height);
    expect(inside(layout.logo.art, safeOf(format))).toBe(true);
    if (layout.headline) {
      expect(inside(layout.headline.text, safeOf(format))).toBe(true);
      expectFits("arvoBold", layout.headline.text.fitted);
    }
  });

  it.each(CASES)("never puts one color twice together in $name with $headline", ({
    format,
    headline,
  }) => {
    const layout = mosaicLayout(format, headline);
    const all = [
      ...layout.tiles,
      { box: layout.logo.tile, tone: "sky" },
      ...(layout.headline ? [{ box: layout.headline.tile, tone: "red" }] : []),
    ];
    for (const [index, { box, tone }] of all.entries()) {
      for (const other of all.slice(index + 1)) {
        if (touch(box, other.box)) expect(other.tone).not.toBe(tone);
      }
    }
    expect(new Set(layout.tiles.map(({ name }) => name)).size).toBe(layout.tiles.length);
  });

  it("draws each Emilia it names", () => {
    for (const { format } of CASES) {
      for (const { name } of mosaicLayout(format, undefined).tiles) {
        expect(Object.keys(HACKUDC_2027.flat)).toContain(name);
      }
    }
  });

  it.each(CAMPAIGN_FORMAT_IDS)("ends every gesture of %s before the still, so it loops", (id) => {
    const { html } = composeWith(mosaicTemplate, {}, CAMPAIGN_FORMATS[id]);
    const ends = [...html.matchAll(/(\d+)ms cubic-bezier\([^)]+\) (-?\d+)ms (\d+)[,;]/g)].map(
      ([, duration, delay, turns]) => Number(duration) * Number(turns) + Number(delay),
    );
    expect(ends.length).toBeGreaterThan(10);
    expect(Math.max(...ends)).toBeLessThanOrEqual(mosaicTemplate.stillAtSeconds * 1000);
    expect(html).not.toContain("Infinity");
  });

  it("escapes the headline and marks the language", () => {
    const { html } = composeWith(mosaicTemplate, { headline: "Ola <mundo>" });
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("Ola &lt;mundo&gt;");
  });
});
