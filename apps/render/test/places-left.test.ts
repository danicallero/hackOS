import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormat,
  type CampaignFormatId,
} from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { Box } from "../src/blocks/box.js";
import { fitSize, textWidth, wrappedLines } from "../src/blocks/text-fit.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { type BrandAsset, BrandStage } from "../src/brand/library.js";
import { BEACON, placesLeftTemplate } from "../src/templates/places-left.js";
import {
  PLACE_SPACING,
  type PlacesLeftLayout,
  placesLeftLayout,
  type TextBlock,
} from "../src/templates/places-left-layout.js";

const fields = {
  status: "A baliza está acesa",
  before: "Quedan",
  count: "80",
  after: "prazas",
  dates: "26–28 FEB 2027",
  place: "A Coruña · 5ª edición · 500 hackers",
  cta: "hackudc.com",
};

const longest = {
  status: `${"W".repeat(15)} ${"W".repeat(16)}`,
  before: "W".repeat(20),
  count: "8888",
  after: `${"W".repeat(11)} ${"W".repeat(12)}`,
  dates: "W".repeat(28),
  place: "WWWWWWW ".repeat(6).trim(),
  cta: "W".repeat(24),
};

const photo: BrandAsset = {
  source: { from: "input", name: "photo", path: "/photos/made-up.png", type: "png" },
  width: 1600,
  height: 900,
};

/** The six formats, and shapes other pieces of #1420 bring. */
const FORMATS: [string, CampaignFormat][] = [
  ...CAMPAIGN_FORMAT_IDS.map((id): [string, CampaignFormat] => [id, CAMPAIGN_FORMATS[id]]),
  ["1200x627", { width: 1200, height: 627, safe: { top: 48, right: 60, bottom: 48, left: 60 } }],
];

const LINK = { qr: "https://hackudc.com/inscricion" };
const CASES = FORMATS.flatMap(([name, format]) =>
  [true, false].flatMap((withPhoto) =>
    [
      ["the published texts", fields],
      ["the published texts and a QR code", { ...fields, ...LINK }],
      ["the longest texts", longest],
      ["the longest texts and a QR code", { ...longest, ...LINK }],
    ].map(
      ([label, input]) =>
        [`${name}, ${withPhoto ? "photo" : "no photo"}, ${label}`, format, input, withPhoto] as [
          string,
          CampaignFormat,
          Record<string, string>,
          boolean,
        ],
    ),
  ),
);

const inside = (box: Box, area: Box) =>
  box.left >= area.left - 0.5 &&
  box.top >= area.top - 0.5 &&
  box.left + box.width <= area.left + area.width + 0.5 &&
  box.top + box.height <= area.top + area.height + 0.5;

const overlap = (a: Box, b: Box) =>
  a.left + 0.5 < b.left + b.width &&
  b.left + 0.5 < a.left + a.width &&
  a.top + 0.5 < b.top + b.height &&
  b.top + 0.5 < a.top + a.height;

const blocksOf = (layout: PlacesLeftLayout): [string, Box][] =>
  (["status", "before", "count", "after", "dates", "place", "cta", "qr"] as const).flatMap(
    (name): [string, Box][] => {
      const box = layout[name];
      return box ? [[name, box]] : [];
    },
  );

function compose(
  formatId: CampaignFormatId,
  input: Record<string, string> = fields,
  images: Record<string, BrandAsset> = { photo },
) {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", brandDir: "/brand" });
  const html = placesLeftTemplate.compose({
    formatId,
    format: CAMPAIGN_FORMATS[formatId],
    locale: "gl",
    fields: input,
    images,
    brand,
  });
  return { html, brand };
}

/** WCAG relative luminance of an sRGB color. */
function luminance(rgb: readonly number[]): number {
  const [r = 0, g = 0, b = 0] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const hex = (color: string) => [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));

function alphaAt(stops: PlacesLeftLayout["scrims"][number]["stops"], point: number): number {
  const next = stops.findIndex(({ at }) => at >= point);
  if (next === -1) return stops.at(-1)?.alpha ?? 0;
  const to = stops[next]!;
  const from = stops[next - 1] ?? to;
  const share = to.at === from.at ? 1 : (point - from.at) / (to.at - from.at);
  return from.alpha + (to.alpha - from.alpha) * share;
}

/** What a white photo looks like under the scrims at a point. */
function whitePhotoAt(layout: PlacesLeftLayout, x: number, y: number): number[] {
  const clear = layout.scrims.reduce(
    (rest, { axis, stops }) => rest * (1 - alphaAt(stops, axis === "x" ? x : y)),
    1,
  );
  return [3, 8, 70].map((channel) => channel * (1 - clear) + 255 * clear);
}

// #1420: how many places are left, a copy of HackUDC's own countdown covers.
describe("places left template", () => {
  it.each(CASES)("keeps every block apart and in the safe zone: %s", (_, format, input, shown) => {
    const layout = placesLeftLayout(format, input, shown);
    const blocks = [...blocksOf(layout), ["emilia", layout.bird] as [string, Box]];
    expect(blocks).toHaveLength(Object.keys(input).length + 1);
    for (const [name, box] of blocks) {
      expect(inside(box, layout.safe), `${name} in the safe zone`).toBe(true);
    }
    for (const [index, [name, box]] of blocks.entries()) {
      for (const [other, otherBox] of blocks.slice(index + 1)) {
        expect(overlap(box, otherBox), `${name} over ${other}`).toBe(false);
      }
    }
  });

  it.each(CASES)("draws no text wider than its block: %s", (_, format, input, shown) => {
    const { place, count, before, after } = placesLeftLayout(format, input, shown);
    const lines = wrappedLines("interBold", input.place ?? "", {
      size: place!.size,
      room: place!.width + 0.5,
      letterSpacing: PLACE_SPACING,
    });
    expect(lines).toBeLessThanOrEqual(place!.lines);
    expect(textWidth("arvoBold", input.count ?? "") * count.size).toBeLessThanOrEqual(count.width);
    expect(before!.size).toBe(after!.size);
  });

  it.each(CASES)("reads over a white photo: %s", (_, format, input) => {
    const layout = placesLeftLayout(format, input, true);
    const { cream, sky } = HACKUDC_2027.palette;
    const colors: [TextBlock | null, string, number][] = [
      [layout.status, BEACON.light, 4.5],
      [layout.before, cream!, 4.5],
      [layout.count, BEACON.light, 3],
      [layout.after, cream!, 4.5],
      [layout.dates, cream!, 4.5],
      [layout.place, sky!, 4.5],
    ];
    for (const [box, color, minimum] of colors) {
      for (const x of [box!.left, box!.left + box!.width]) {
        for (const y of [box!.top, box!.top + box!.height]) {
          const behind = luminance(whitePhotoAt(layout, x, y));
          const contrast = (luminance(hex(color)) + 0.05) / (behind + 0.05);
          expect(contrast).toBeGreaterThanOrEqual(minimum);
        }
      }
    }
  });

  it("leaves the people between the texts almost clear", () => {
    for (const id of ["instagram-post", "square", "story", "screen-vertical"] as const) {
      const layout = placesLeftLayout(CAMPAIGN_FORMATS[id], fields, true);
      expect(Math.min(...layout.scrims[0]!.stops.map(({ alpha }) => alpha))).toBeLessThan(0.15);
    }
  });

  it("keeps the published sizes with the published texts", () => {
    const sizes = (id: CampaignFormatId) => {
      const { before, count, dates } = placesLeftLayout(CAMPAIGN_FORMATS[id], fields, true);
      return [before?.size, count.size, dates?.size];
    };
    expect(sizes("story")).toEqual([128, 330, 54]);
    expect(sizes("instagram-post")).toEqual([100, 250, 46]);
    expect(sizes("screen")).toEqual([130, 360, 50]);
  });

  it.each(CAMPAIGN_FORMAT_IDS)("sets no published text under 20 px in %s", (id) => {
    const layout = placesLeftLayout(CAMPAIGN_FORMATS[id], { ...fields, ...LINK }, true);
    for (const name of ["status", "dates", "place", "cta"] as const) {
      expect(layout[name]?.size).toBeGreaterThanOrEqual(20);
    }
  });

  it.each(FORMATS)("takes any subset of the fields in %s", (_, format) => {
    for (const name of Object.keys(fields)) {
      const alone = placesLeftLayout(format, { count: "7", [name]: longest.count }, true);
      expect(blocksOf(alone).map(([block]) => block)).toContain(name);
      const without = placesLeftLayout(format, { ...fields, count: "7", [name]: "" }, true);
      for (const [, box] of blocksOf(without)) expect(inside(box, without.safe)).toBe(true);
    }
  });

  it("puts the words around the number in the order of each language", () => {
    const spanish = compose("story", { before: "Quedan", count: "80", after: "plazas" }).html;
    expect(spanish).toContain("<span>Quedan</span>");
    expect(spanish).toContain("<span>80</span>");
    expect(spanish).toContain("<span>plazas</span>");
    const layout = placesLeftLayout(
      CAMPAIGN_FORMATS.story,
      { count: "80", after: "places left" },
      true,
    );
    expect(layout.before).toBeNull();
    expect(layout.count.top).toBe(layout.safe.top);
    expect(compose("story", { count: "80", after: "places left" }).html).not.toContain(
      'id="before"',
    );
  });

  it("escapes the fields and carries the request's language", () => {
    const { html } = compose("story", { ...fields, place: "<b>A Coruña</b> & máis" });
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("&lt;b&gt;A Coruña&lt;/b&gt; &amp; máis");
    expect(html).not.toContain("<b>A Coruña");
  });

  it("fills the frame with a copy of the photo, or takes the plain ground without one", () => {
    const withPhoto = compose("story");
    expect(withPhoto.html).toMatch(/<img id="photo" src="assets\/\d+-photo\.png"/);
    expect(withPhoto.html).toContain("object-fit: cover");
    expect(withPhoto.html).not.toContain("made-up");
    expect(withPhoto.brand.sources()).toContain("input:photo");
    const plain = compose("story", fields, {});
    expect(plain.html).not.toContain('id="photo"');
    expect(plain.html).not.toContain('id="shade"');
    expect(plain.html).toContain('id="beam"');
  });

  it("draws a QR code only for the request's own link", () => {
    expect(compose("screen").html).not.toContain('id="qr"');
    expect(compose("screen", { ...fields, ...LINK }).html).toContain('id="qr"');
    for (const [, format] of FORMATS) {
      const { qr } = placesLeftLayout(format, { ...fields, ...LINK }, true);
      expect(qr!.width).toBeGreaterThanOrEqual(200);
    }
  });

  it("flashes the beacon once a second and ends on the frame it starts with", () => {
    const { html, brand } = compose("screen");
    expect(brand.sources().filter((source) => source.includes("emilia-beacon"))).toHaveLength(9);
    const turns = [...html.matchAll(/animation: turn-\d (\d+)s linear (\d+) both/g)];
    expect(turns).toHaveLength(8);
    for (const [, seconds, times] of turns) {
      expect(Number(seconds)).toBeGreaterThanOrEqual(1);
      expect(Number(seconds) * Number(times)).toBe(placesLeftTemplate.durationSeconds);
    }
    // The words come in after the first frame and are gone before the last one.
    expect(html).toContain("#texts { animation: out 600ms ease-in 7.2s forwards; }");
  });

  it("draws the Inter texts as measured, without the kerning that widens some pairs", () => {
    expect(compose("story").html).toContain(
      "#status, #cta, #dates, #place { font-kerning: none; }",
    );
  });

  it("asks only for font weights it loads", () => {
    const { html } = compose("story", { ...fields, ...LINK });
    const loaded = [...html.matchAll(/@font-face \{ font-family: "(\w+)"; font-weight: (\d+)/g)];
    const weights = (family: string) =>
      loaded.filter(([, name]) => name === family).map(([, , weight]) => weight);
    expect(weights("Arvo")).toContain("700");
    const css = html.replace(/@font-face[^}]*\}/g, "");
    for (const [, weight] of css.matchAll(/font-weight: (\d+)/g)) {
      expect(weights("Inter")).toContain(weight);
    }
  });

  it("measures the status with the weight it is drawn in", () => {
    const { status, textUnit } = placesLeftLayout(CAMPAIGN_FORMATS.story, longest, true);
    const text = longest.status;
    const room = status!.width - (2 * 26 + 18 + 14) * textUnit;
    expect(
      fitSize("interExtrabold", text, { max: 30, room: room + 0.5, letterSpacing: 0.14 }),
    ).toBe(status!.size);
  });
});
