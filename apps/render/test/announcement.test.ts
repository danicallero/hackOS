import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormatId,
} from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { BrandStage } from "../src/brand/library.js";
import {
  announcementLayout,
  announcementTemplate,
  headlineScale,
} from "../src/templates/announcement.js";

const fields = {
  kicker: "Inscricións abertas",
  headline: "36 horas para <construír> o que queiras",
  dates: "12-14 de marzo de 2027",
  place: "Facultade de Informática & A Coruña",
  cta: "hackudc.com",
};

function compose(formatId: CampaignFormatId, input: Record<string, string> = fields) {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", brandDir: "/brand" });
  const html = announcementTemplate.compose({
    formatId,
    format: CAMPAIGN_FORMATS[formatId],
    locale: "gl",
    fields: input,
    brand,
  });
  return { html, brand };
}

/** The px value a CSS rule gives one property of `#id`. */
function cssPx(html: string, id: string, property: string): number {
  const rule = new RegExp(`#${id} \\{[^}]*?\\b${property}: (\\d+)px`).exec(html);
  if (!rule) throw new Error(`No ${property} on #${id}`);
  return Number(rule[1]);
}

// #1420: the announcement piece in the six formats.
describe("announcement template", () => {
  it.each([
    ["x-landscape", "side", 1],
    ["screen", "side", 1],
    ["square", "side", 1],
    ["instagram-post", "stack", 1],
    ["story", "stack", 1.25],
    ["screen-vertical", "stack", 1.25],
  ] as const)("lays %s out as %s with text at %s×", (formatId, arrangement, text) => {
    expect(announcementLayout(CAMPAIGN_FORMATS[formatId])).toMatchObject({ arrangement, text });
  });

  it.each(CAMPAIGN_FORMAT_IDS)("keeps the text of %s inside the safe zone", (formatId) => {
    const { html } = compose(formatId);
    const { safe } = CAMPAIGN_FORMATS[formatId];
    expect(cssPx(html, "text", "top")).toBe(safe.top);
    expect(cssPx(html, "text", "left")).toBe(safe.left);
    expect(cssPx(html, "text", "right")).toBeGreaterThanOrEqual(safe.right);
    expect(cssPx(html, "text", "bottom")).toBeGreaterThanOrEqual(safe.bottom);
  });

  it("leaves Emilia room beside the text column when they share a row", () => {
    const format = CAMPAIGN_FORMATS.square;
    const layout = announcementLayout(format);
    const emiliaWidth =
      (layout.emiliaHeight * HACKUDC_2027.characters.emiliaWave!.width) /
      HACKUDC_2027.characters.emiliaWave!.height;
    const emiliaLeft = format.width - format.safe.right - layout.unit * 2 - emiliaWidth;
    expect(layout.textWidth * format.width).toBeLessThan(emiliaLeft);
  });

  it("escapes every field and marks the language", () => {
    const { html } = compose("instagram-post");
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("36 horas para &lt;construír&gt; o que queiras");
    expect(html).toContain("Facultade de Informática &amp; A Coruña");
    expect(html).not.toContain("<construír>");
    expect(html).not.toContain("<script");
  });

  it("drops the optional lines it was not given", () => {
    const { html } = compose("story", { headline: "HackUDC 2027", dates: "12-14 de marzo" });
    expect(html).not.toContain('id="kicker"');
    expect(html).not.toContain('id="cta"');
    expect(html).toContain('<p id="details" class="in"><span>12-14 de marzo</span></p>');
  });

  it("shrinks long headlines, never below 60 %", () => {
    expect(headlineScale("HackUDC 2027")).toBe(1);
    expect(headlineScale("a".repeat(56))).toBeCloseTo(Math.SQRT1_2);
    expect(headlineScale("a".repeat(90))).toBeCloseTo(0.6);
  });

  it("uses the official cream lockup, Emilia, the gulls and the galleries", () => {
    const { brand } = compose("screen");
    const art = brand.sources().filter((source) => !source.endsWith(".woff2"));
    expect(art).toEqual([
      "repo:apps/web/public/errors/nube.png",
      "brand-dir:illustrations/seagull-wings-up.svg",
      "brand-dir:illustrations/seagull-wings-down.svg",
      "brand-dir:illustrations/gallery-1.svg",
      "brand-dir:illustrations/gallery-3.svg",
      "brand-dir:characters/emilia-wave.png",
      "brand-dir:logos/hackudc-2027-horizontal-cream.svg",
    ]);
  });

  it("ends with the frame it starts on, so screens can loop it", () => {
    const { html } = compose("screen");
    // Text and Emilia leave before the end; everything else moves in whole cycles.
    for (const [, ms, delay] of html.matchAll(/out (\d+)ms ease-in ([\d.]+)s/g)) {
      expect(Number(delay) + Number(ms) / 1000).toBeLessThanOrEqual(
        announcementTemplate.durationSeconds,
      );
    }
    const cycles = [...html.matchAll(/(\w+) ([\d.]+)s ease-in-out (\d+) alternate/g)];
    expect(cycles.map(([, name]) => name ?? "").sort((a, b) => a.localeCompare(b))).toEqual([
      "bob",
      "drift",
    ]);
    for (const [, , seconds, count] of cycles) {
      expect(Number(count) % 2).toBe(0);
      expect(Number(seconds) * Number(count)).toBe(announcementTemplate.durationSeconds);
    }
  });
});
