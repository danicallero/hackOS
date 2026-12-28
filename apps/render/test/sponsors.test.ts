import { CAMPAIGN_FORMATS, type CampaignFormat } from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { Box } from "../src/blocks/poster.js";
import { linesHeight } from "../src/blocks/stage.js";
import { textWidth } from "../src/blocks/text-fit.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { type BrandAsset, BrandStage } from "../src/brand/library.js";
import {
  gridOf,
  placeLogo,
  SINK,
  type SponsorsLayout,
  sponsorsLayout,
  sponsorsTemplate,
} from "../src/templates/sponsors.js";
import { inside } from "./layout-checks.js";
import {
  endsOfMotion,
  expectApart,
  FORMATS,
  fontSize,
  unloadedWeights,
  widest,
} from "./scene-checks.js";
import { standInFiles } from "./stand-in-art.js";

const fields = {
  headline: "Grazas a <todos>!",
  lead: "Sen vós non habería HackUDC & festa.",
  edition: "5ª edición",
  infoLabel: "Máis info en:",
  cta: "www.hackudc.com",
};
const INPUTS: [string, Record<string, string>][] = [
  ["usual texts", fields],
  ["widest letters", widest(sponsorsTemplate)],
  ["no optional field", { headline: "Thanks!" }],
  ["no link", { headline: "Thanks!", lead: fields.lead }],
  ["only the label", { headline: "Thanks!", infoLabel: "Stand 4" }],
];
const COUNTS = Array.from({ length: 11 }, (_, index) => index + 2);
const CASES = FORMATS.flatMap(([name, format]) =>
  INPUTS.flatMap(([text, input]) => COUNTS.map((count) => ({ name, format, text, input, count }))),
);
const SHAPES = [
  [1800, 360],
  [900, 900],
  [500, 1200],
  [4000, 100],
  [40, 40],
] as const;

const logo = (name: string, width = 1800, height = 360): BrandAsset => ({
  source: { from: "input", name, path: `/tmp/${name}.png`, type: "png" },
  width,
  height,
});

function compose(
  input: Record<string, string> = fields,
  names: readonly string[] = ["logo1", "logo2", "logo3"],
  format: CampaignFormat = CAMPAIGN_FORMATS.screen,
) {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", files: standInFiles("/brand") });
  const html = sponsorsTemplate.compose({
    formatId: "screen",
    format,
    locale: "gl",
    fields: input,
    images: Object.fromEntries(names.map((name) => [name, logo(name)])),
    brand,
  });
  return { html, brand };
}

/** The blocks drawn with these fields, which must not touch each other. */
function blocks(layout: SponsorsLayout, input: Record<string, string>): Record<string, Box> {
  const { lockup, tag, title, lead, pill, emilia, cards } = layout;
  return {
    ...{ lockup, title },
    // Her foot is in front of the card she stands on.
    emilia: { ...emilia, height: emilia.height * (1 - SINK) - 0.5 },
    ...Object.fromEntries(cards.map((card, index) => [`card ${index}`, card])),
    ...(input.edition && { tag }),
    ...(input.lead && { lead }),
    ...((input.cta ?? input.infoLabel) && { pill }),
  };
}

// #1420, H50: thanks to every sponsor at once.
describe("sponsors template", () => {
  it("keeps every block apart and in the safe zone, from 2 logos to 12", () => {
    for (const { name, format, text, input, count } of CASES) {
      const layout = sponsorsLayout(format, input, count);
      const drawn = blocks(layout, input);
      expectApart(drawn, layout.safe);
      expect(layout.cards, `${name}, ${text}`).toHaveLength(count);
    }
  });

  it("gives every sponsor a card of the same size, and centers a last row that is not full", () => {
    const box = { left: 100, top: 50, width: 900, height: 600 };
    for (const count of COUNTS) {
      const cards = gridOf(count, box);
      for (const { width, height } of cards) {
        expect(width).toBeCloseTo(cards[0]?.width ?? 0);
        expect(height).toBeCloseTo(cards[0]?.height ?? 0);
      }
      const bottom = Math.max(...cards.map(({ top }) => top));
      const last = cards.filter(({ top }) => top === bottom);
      const [start, end] = [last[0], last.at(-1)];
      const center = ((start?.left ?? 0) + (end?.left ?? 0) + (end?.width ?? 0)) / 2;
      expect(center, `${count} logos`).toBeCloseTo(box.left + box.width / 2);
    }
  });

  it("leaves the grid empty without logos", () => {
    expect(gridOf(0, { left: 100, top: 50, width: 900, height: 600 })).toEqual([]);
  });

  it("holds a logo of any shape whole, in its proportions and clear of the edges", () => {
    for (const { format, count } of CASES) {
      const [card] = sponsorsLayout(format, fields, count).cards;
      if (!card) throw new Error("No card");
      const clear = Math.min(card.width, card.height) * 0.14;
      const room = {
        left: clear,
        top: clear,
        width: card.width - 2 * clear,
        height: card.height - 2 * clear,
      };
      for (const [width, height] of SHAPES) {
        const placed = placeLogo({ width, height }, card);
        expect(placed.width / placed.height).toBeCloseTo(width / height);
        expect(inside(placed, room)).toBe(true);
      }
    }
  });

  it("fits the words in their blocks and never under 20 px with the usual texts", () => {
    for (const { format, input } of CASES) {
      const { title, lead } = sponsorsLayout(format, input, 6);
      for (const word of (input.headline ?? "").toUpperCase().split(" ")) {
        expect(textWidth("arvoBold", word) * title.size).toBeLessThanOrEqual(title.width);
      }
      const style = { font: "interRegular", max: 42, lineHeight: 1.36 } as const;
      if (input.lead) {
        expect(linesHeight(input.lead, lead.size, lead.width, style)).toBeLessThanOrEqual(
          lead.height,
        );
      }
    }
    for (const format of Object.values(CAMPAIGN_FORMATS)) {
      const layout = sponsorsLayout(format, fields, 12);
      const { html } = compose(fields, ["logo1", "logo2"], format);
      const drawn = [fontSize(html, "cta"), fontSize(html, "info-label")];
      const sizes = [layout.title.size, layout.tag.size, layout.lead.size, ...drawn];
      for (const size of sizes) expect(size * layout.scale).toBeGreaterThanOrEqual(20);
    }
  });

  it("draws the logos by their number, skipping the ones that were not given", () => {
    const { html, brand } = compose(fields, ["logo10", "logo2", "logo1"]);
    expect(html.match(/id="card-\d+"/g)).toHaveLength(3);
    const logos = brand.sources().filter((source) => source.startsWith("input:"));
    expect(logos).toEqual(["input:logo1", "input:logo2", "input:logo10"]);
  });

  it("puts the logos on white, or on navy when the request says so", () => {
    expect(compose().html).toContain('class="logo light"');
    expect(compose({ ...fields, logoSurface: "dark" }).html).toContain('class="logo dark"');
  });

  it("escapes every field, marks the language and leaves out what was not given", () => {
    const { html } = compose();
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("Grazas a &lt;todos&gt;!");
    expect(html).toContain("HackUDC &amp; festa.");
    const bare = compose({ headline: "Thanks!" }).html;
    for (const id of ["lead", "pill", "edition"]) {
      expect(bare).not.toContain(`id="${id}"`);
    }
  });

  it("asks only for the font weights the library loads", () => {
    expect(unloadedWeights(compose().html)).toEqual([]);
  });

  it("has every logo in place before the still and nothing left at the end", () => {
    const names = Array.from({ length: 12 }, (_, index) => `logo${index + 1}`);
    const { html } = compose(fields, names);
    const delays = [...html.matchAll(/#card-\d+ \{ animation-delay: (\d+)ms/g)].map(([, delay]) =>
      Number(delay),
    );
    expect(delays).toHaveLength(12);
    expect(Math.max(...delays) + 600).toBeLessThan(sponsorsTemplate.stillAtSeconds * 1000);
    for (const end of endsOfMotion(html)) expect(end).toBeLessThanOrEqual(7.9);
  });
});
