import {
  type CampaignDesign,
  DESIGN_ART,
  type DesignLayer,
  emptyDesign,
  flatArtName,
} from "@hackos/shared/campaign-design";
import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormatId,
  campaignOutputFormat,
} from "@hackos/shared/campaign-render";
import { campaignBrandSlots } from "@hackos/shared/campaign-template-brand";
import { describe, expect, it } from "vitest";
import { gesturesEnd } from "../src/blocks/flat-emilia.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { type BrandAsset, BrandStage } from "../src/brand/library.js";
import { composePiece } from "../src/render.js";
import { designTemplate } from "../src/templates/design.js";
import { expectEscaped } from "./scene-checks.js";
import { standInFiles } from "./stand-in-art.js";

const PHOTO: BrandAsset = {
  source: { from: "input", name: "image1", path: "/photo.png", type: "png" },
  ...{ width: 1200, height: 800 },
};
const common = { opacity: 100, lock: "none", hidden: false } as const;
const box = { left: 100, top: 200, width: 600, height: 150 };
const words: Extract<DesignLayer, { kind: "text" }> = {
  ...{ kind: "text", id: "text1", box, ...common, font: "heading", weight: 700, size: 120 },
  ...{ align: "center", verticalAlign: "bottom", color: "accent" },
};
const drawing = (art: string, id = "brand1"): DesignLayer => ({
  ...{ kind: "brand", id, box, ...common, art, tone: "dark", outline: false },
});
const design = (layers: DesignLayer[], changes: Partial<CampaignDesign> = {}): CampaignDesign => ({
  ...emptyDesign("square"),
  layers,
  ...changes,
});

function compose(
  own: CampaignDesign,
  fields: Record<string, string> = {},
  {
    formatId = "square",
    output = "png",
  }: { formatId?: CampaignFormatId; output?: "png" | "mp4" } = {},
) {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", files: standInFiles("/brand") });
  const html = designTemplate.compose({
    ...{ formatId, format: campaignOutputFormat(CAMPAIGN_FORMATS[formatId], output) },
    ...{ locale: "gl", fields, images: { image1: PHOTO }, design: own, brand },
  });
  return { html, brand };
}
const layerOf = (html: string, id: string) =>
  new RegExp(`<div class="layer" data-design-layer="${id}" style="([^"]*)"`).exec(html)?.[1];
const sizeOf = (html: string) => Number(/data-size="(\d+)"/.exec(html)?.[1]);

// #1420, H55
describe("design template", () => {
  it("puts each layer in its box, over the ones before it", () => {
    const { html } = compose(design([drawing("flat.newYear"), { ...words, opacity: 40 }]), {
      text1: "Ola",
    });
    expect(layerOf(html, "brand1")).toBe(
      "left:100px;top:200px;width:600px;height:150px;z-index:0;opacity:1",
    );
    expect(layerOf(html, "text1")).toContain("z-index:1;opacity:0.4");
  });

  it("escapes the words, keeps their lines and asks only for loaded weights", () => {
    const body = { ...words, id: "text2", font: "body", weight: 600 } as const;
    const { html } = compose(design([words, body]), { text1: "Ola <b>\nmundo", text2: "A & B" });
    expectEscaped(html, ["Ola &lt;b&gt;\nmundo", "A &amp; B"]);
    expect(html).toContain("white-space: pre-line");
    const loaded = [...html.matchAll(/font-weight: (\d00); src/g)].map(([, weight]) => weight);
    const asked = [...html.matchAll(/font-weight:(\d00);/g)].map(([, weight]) => weight);
    expect(asked).toEqual(["700", "600"]);
    expect(loaded).toEqual(expect.arrayContaining(asked));
  });

  it("shrinks a text until it fits its box, and never grows it", () => {
    const short = compose(design([words]), { text1: "Ola" });
    const long = compose(design([words]), {
      text1: "Un texto que non collería nunha liña tan curta",
    });
    const lines = compose(design([words]), { text1: "Un\ndous\ntres" });
    expect(sizeOf(short.html)).toBe(120);
    expect(sizeOf(long.html)).toBeLessThan(80);
    expect(sizeOf(lines.html)).toBe(Math.floor(150 / 3 / 1.12));
  });

  it("leaves out what is hidden and keeps the place of what is still to fill", () => {
    const { html } = compose(design([words, { ...drawing("characters.crab"), hidden: true }]));
    expect(layerOf(html, "text1")).toBeDefined();
    expect(html).not.toContain('class="words"');
    expect(layerOf(html, "brand1")).toBeUndefined();
  });

  it.each(DESIGN_ART)("draws %s with the files it says", (art) => {
    const own = design([drawing(art)]);
    const { html, brand } = compose(own);
    const slots = campaignBrandSlots("design", {
      ...{ format: "square", fields: {}, images: [], design: own },
    });
    const used = brand.sources().flatMap((source) => /^brand:(.*)$/.exec(source)?.[1] ?? []);
    expect(used).toEqual(slots);
    const name = flatArtName(art);
    if (!name) return;
    expect(html).toContain('id="brand1" class="flat"');
    const end = gesturesEnd(HACKUDC_2027, [{ id: "brand1", name, start: 1.6 }]);
    expect(end).toBeLessThanOrEqual(designTemplate.stillAtSeconds);
  });

  it("puts more galleries in a wider box instead of taller ones", () => {
    const wide = {
      ...drawing("illustrations.gallery1"),
      box: { ...box, width: 1800, height: 200 },
    };
    const { html } = compose(design([wide]));
    expect(html.match(/height:auto/g)).toHaveLength(4);
  });

  it("covers the extra pixel of a video of an odd height", () => {
    const own = design(
      [
        {
          ...{
            kind: "shape",
            id: "shape1",
            ...common,
            shape: "rectangle",
            color: "dark",
            radius: 0,
          },
          box: { left: 0, top: 500, width: 1200, height: 127 },
        },
      ],
      { format: "link-preview" },
    );
    const { html } = compose(own, {}, { formatId: "link-preview", output: "mp4" });
    expect(layerOf(html, "shape1")).toContain("height:128px");
  });

  it.each(CAMPAIGN_FORMAT_IDS)("draws in %s a design made in another format", (formatId) => {
    const { html } = compose(
      design([words, drawing("flat.party")]),
      { text1: "Ola" },
      { formatId },
    );
    expect(layerOf(html, "text1")).toBeDefined();
    expect(sizeOf(html)).toBeGreaterThanOrEqual(20);
  });
});

describe("a request with a design", () => {
  const piece = (request: object) =>
    composePiece(
      { format: "square", locale: "gl", output: "png", ...request },
      { brand: HACKUDC_2027, brandRoots: { repo: "/repo", files: {} } },
    );

  it("needs the design, and no other template takes one", async () => {
    await expect(piece({ template: "design" })).rejects.toThrow('Template "design" needs a design');
    await expect(
      piece({ template: "sample", fields: { title: "Ola" }, design: design([]) }),
    ).rejects.toThrow('Template "sample" takes no design');
  });

  it("refuses the text of a layer it does not have", async () => {
    await expect(
      piece({ template: "design", design: design([words]), fields: { text2: "Ola" } }),
    ).rejects.toThrow('Template "design" has no field text2');
  });
});

describe("what HyperFrames refuses to make a video of (#1420)", () => {
  it("is in no layer: its own old attributes name a layer too", () => {
    const { html } = compose(design([words, drawing("flat.hello")]), { text1: "Ola" });
    expect(html).toContain("data-design-layer=");
    expect(html).not.toMatch(/\sdata-(?:layer|end)=/);
  });
});
