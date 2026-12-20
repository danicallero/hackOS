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
  fitText,
  headlineScale,
  headlineSize,
  streetlightHeight,
  textBox,
  textHeight,
} from "../src/templates/announcement.js";

const fields = {
  edition: "5ª edición",
  headline: "Inscricións <abertas>!",
  lead: "Demostra as túas habilidades & conecta con empresas.",
  place: "Facultade de Informática (UDC)",
  dates: "26-28 de febreiro de 2027",
  people: "500 hackers",
  duration: "36 horas",
  cta: "hackudc.com",
  ribbon: "Inscricións abertas · Únete agora",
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
  const rule = new RegExp(`#${id} \\{[^}]*?\\b${property}: (-?\\d+)px`).exec(html);
  if (!rule) throw new Error(`No ${property} on #${id}`);
  return Number(rule[1]);
}

const streetlightOf = (formatId: CampaignFormatId) => {
  const layout = announcementLayout(CAMPAIGN_FORMATS[formatId]);
  const placement = layout.cast.find(({ name }) => name === "streetlight");
  if (!placement) throw new Error(`No streetlight in ${formatId}`);
  return { layout, placement };
};

// #1420: the registration announcement in the six formats.
describe("announcement template", () => {
  it.each([
    ["x-landscape", "side", 1],
    ["screen", "side", 1],
    ["square", "side", 1],
    ["instagram-post", "stack", 1],
    ["story", "stack", 1.35],
    ["screen-vertical", "stack", 1.35],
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

  it.each([
    "instagram-post",
    "story",
    "screen-vertical",
  ] as const)("keeps Emilia under the text in %s", (formatId) => {
    const format = CAMPAIGN_FORMATS[formatId];
    const { layout, placement } = streetlightOf(formatId);
    // Emilia stands at 90 % of the streetlight's height and is 34 % of it tall.
    const emiliaTop =
      placement.y * format.height + streetlightHeight(format, layout, placement) * (0.9 + 0.34);
    expect(emiliaTop).toBeLessThanOrEqual(format.height * layout.textFloor);
  });

  it.each([
    "square",
    "x-landscape",
    "screen",
  ] as const)("puts Emilia beside the text column in %s", (formatId) => {
    const format = CAMPAIGN_FORMATS[formatId];
    const { layout, placement } = streetlightOf(formatId);
    const light = HACKUDC_2027.illustrations.streetlight!;
    const lightWidth = (streetlightHeight(format, layout, placement) * light.width) / light.height;
    const emiliaLeft = placement.x * format.width - lightWidth / 2 + lightWidth * 0.16;
    expect(emiliaLeft).toBeGreaterThan(layout.textWidth * format.width);
  });

  it("sizes the headline so its longest word fits on a line", () => {
    expect(headlineSize("REGISTRATION IS OPEN!", 100, 900)).toBeCloseTo(900 / (12 * 0.76));
    expect(headlineSize("HackUDC", 100, 900)).toBe(100);
    expect(headlineScale("HackUDC 2027")).toBe(1);
    expect(headlineScale("a".repeat(60))).toBeCloseTo(Math.sqrt(0.4));
  });

  const longest = Object.fromEntries(
    Object.entries(announcementTemplate.fieldMaxLength ?? {}).map(([name, max]) => [
      name,
      "Lorem ipsum dolor sit amet, consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua".slice(
        0,
        max,
      ),
    ]),
  );

  it.each(CAMPAIGN_FORMAT_IDS)("shrinks text at every field's maximum to fit %s", (formatId) => {
    const format = CAMPAIGN_FORMATS[formatId];
    const layout = announcementLayout(format);
    const fit = fitText(longest, format, layout);
    const box = textBox(format, layout);
    expect(fit).toBeLessThan(1);
    expect(fit).toBeGreaterThanOrEqual(0.55);
    expect(
      textHeight(longest, layout.unit * layout.text * fit, layout, box.width),
    ).toBeLessThanOrEqual(box.height);
  });

  it("keeps short copy at full size in the wide formats", () => {
    for (const formatId of ["x-landscape", "screen", "square"] as const) {
      const format = CAMPAIGN_FORMATS[formatId];
      expect(
        fitText({ headline: "HackUDC", dates: "26-28 Feb" }, format, announcementLayout(format)),
      ).toBe(1);
    }
  });

  it("escapes every field and marks the language", () => {
    const { html } = compose("instagram-post");
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("Inscricións &lt;abertas&gt;!");
    expect(html).toContain("Demostra as túas habilidades &amp; conecta con empresas.");
    expect(html).not.toContain("<abertas>");
    expect(html).not.toContain("<script");
  });

  it("shows each fact it was given with its icon, and only those", () => {
    const { html } = compose("square", { headline: "HackUDC", dates: "26-28 Feb", people: "500" });
    expect(html.match(/<li><svg/g)).toHaveLength(2);
    expect(html).toContain("<span>26-28 Feb</span>");
    expect(html).not.toContain("Facultade");
  });

  it("drops the optional parts it was not given", () => {
    const { html } = compose("story", { headline: "HackUDC 2027" });
    for (const id of ["edition", "lead", "facts", "cta", "ribbon"]) {
      expect(html).not.toContain(`id="${id}"`);
    }
  });

  it("uses the lockup, Emilia on the streetlight, the past mascots and the galleries", () => {
    const { brand } = compose("screen");
    const art = brand.sources().filter((source) => !source.endsWith(".woff2"));
    expect(art.sort((a, b) => a.localeCompare(b))).toEqual([
      "brand-dir:characters/crab-laptop.png",
      "brand-dir:characters/emilia.png",
      "brand-dir:characters/octopus.png",
      "brand-dir:characters/scallop.png",
      "brand-dir:characters/shrimp.png",
      "brand-dir:illustrations/gallery-2.svg",
      "brand-dir:illustrations/seagull-wings-down.svg",
      "brand-dir:illustrations/seagull-wings-up.svg",
      "brand-dir:illustrations/streetlight.svg",
      "brand-dir:logos/hackudc-2027-horizontal-cream.svg",
    ]);
  });

  it("ends with the frame it starts on, so screens can loop it", () => {
    const { html } = compose("screen");
    const duration = announcementTemplate.durationSeconds;
    // Text and cast leave before the end.
    expect(html).toMatch(/#text \{[^}]*animation: out 600ms ease-in 7\.2s forwards/);
    expect(html).toContain("animation-delay:300ms, 7.2s");
    // The ribbon scrolls exactly one copy of its text over the whole video.
    expect(html).toContain(`animation: run ${duration}s linear both`);
    expect(html).toContain("@keyframes run { to { transform: translateX(-50%); } }");
    // The gull bobs and flaps in whole cycles; Emilia's sway ends where it started.
    expect(html).toContain("animation: bob 1s ease-in-out 8 alternate both");
    expect(html).toContain("animation: flap 500ms linear 16 both");
    expect(html).toContain("animation: sway 2.8s ease-in-out 1.6s 2;");
  });
});
