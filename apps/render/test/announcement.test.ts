import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormatId,
} from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import { type Box, headlineSize } from "../src/blocks/poster.js";
import { textWidth } from "../src/blocks/text-fit.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { type BrandAsset, BrandStage } from "../src/brand/library.js";
import {
  announcementTemplate,
  fitStamp,
  type PosterLayout,
  posterLayout,
} from "../src/templates/announcement.js";
import { inside, overlap } from "./layout-checks.js";
import { standInFiles } from "./stand-in-art.js";

const fields = {
  edition: "5ª edición",
  headline: "Inscricións <abertas>!",
  lead: "Demostra as túas habilidades & conecta con empresas.",
  place: "Facultade Informática (UDC)",
  dates: "26 - 28 Febreiro 2027",
  people: "500 Hackers",
  duration: "36 horas",
  infoLabel: "Máis info en:",
  cta: "www.hackudc.com",
  stamp: "Rexístrate agora",
  organizer: "Organiza:",
  partners: "Colabora:",
};

const logo = (name: string, type = "png"): BrandAsset => ({
  source: { from: "input", name, path: `/${name}.${type}`, type },
  ...{ width: 600, height: 200 },
});

function compose(
  formatId: CampaignFormatId,
  input: Record<string, string> = fields,
  images: Record<string, BrandAsset> = {},
) {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", files: standInFiles("/brand") });
  const html = announcementTemplate.compose({
    formatId,
    format: CAMPAIGN_FORMATS[formatId],
    locale: "gl",
    fields: input,
    images,
    brand,
  });
  return { html, brand };
}

/** The link preview has a composition and tests of its own. */
const POSTER_FORMAT_IDS = CAMPAIGN_FORMAT_IDS.filter((id) => id !== "link-preview");

const layoutOf = (formatId: CampaignFormatId, input: Record<string, string> = fields) =>
  posterLayout(CAMPAIGN_FORMATS[formatId], input);

/** The blocks that carry words or the QR code. */
const textBlocks = (layout: PosterLayout): Box[] => [
  layout.lockup,
  layout.bubble,
  layout.lead,
  layout.facts,
  layout.qr,
  layout.pill,
  layout.footer,
];

// #1420: the registration announcement, a copy of the published 2027 poster.
describe("announcement template", () => {
  it.each([
    ["screen", "poster"],
    ["x-landscape", "poster"],
    ["square", "stack"],
    ["instagram-post", "stack"],
    ["story", "stack"],
    ["screen-vertical", "stack"],
  ] as const)("lays %s out as %s", (formatId, arrangement) => {
    expect(layoutOf(formatId).arrangement).toBe(arrangement);
  });

  it("keeps the poster's geometry in 16:9, scaled into the screen's safe zone", () => {
    const layout = layoutOf("screen");
    expect(layout.scale).toBeCloseTo(1728 / 1796);
    // Relative positions are the poster's: lockup 58 in from the frame, bubble 88 under it.
    expect(layout.lockup.left - layout.frame.left).toBe(58);
    expect(layout.bubble.top - layout.lockup.top).toBe(156);
    expect(layout.qr.left - layout.frame.left).toBe(1240);
    expect(layout.footer.top - layout.frame.top).toBe(785);
    // x-landscape is the same poster at its own size.
    const small = layoutOf("x-landscape");
    expect(small.qr.left - small.frame.left).toBe(1240);
  });

  it.each(POSTER_FORMAT_IDS)("keeps every block with words in the safe zone of %s", (formatId) => {
    const layout = layoutOf(formatId);
    for (const box of textBlocks(layout)) expect(inside(box, layout.safe)).toBe(true);
    const { x, y, r } = layout.stamp;
    expect(inside({ left: x - r, top: y - r, width: 2 * r, height: 2 * r }, layout.safe)).toBe(
      true,
    );
  });

  it.each(POSTER_FORMAT_IDS)("keeps the blocks of %s apart", (formatId) => {
    const layout = layoutOf(formatId);
    const tag = { left: layout.lockup.left + 650, top: layout.lockup.top, width: 300, height: 100 };
    expect(overlap(tag, layout.badge)).toBe(false);
    expect(overlap(layout.frame, layout.footer)).toBe(false);
    expect(overlap(layout.lead, layout.qr)).toBe(false);
    expect(overlap(layout.facts, layout.qr)).toBe(false);
    expect(overlap(layout.bubble, layout.qr)).toBe(false);
    expect(overlap(layout.pill, layout.qr)).toBe(false);
    expect(overlap(layout.pill, layout.footer)).toBe(false);
    expect(overlap(layout.qr, layout.footer)).toBe(false);
  });

  it.each(POSTER_FORMAT_IDS)("gives the QR code of %s at least 300 px", (formatId) => {
    const layout = layoutOf(formatId);
    expect(layout.qr.width * layout.scale).toBeGreaterThanOrEqual(300);
  });

  it.each(POSTER_FORMAT_IDS)("keeps a lead of one long word inside its line in %s", (formatId) => {
    const lead = "m".repeat(60);
    const { lead: box } = layoutOf(formatId, { ...fields, lead });
    expect(textWidth("interRegular", lead) * box.size).toBeLessThanOrEqual(box.width);
  });

  it("gives a blank fact no column", () => {
    const { place: _, ...withoutPlace } = { ...fields, people: "Quinientas persoas" };
    const blank = layoutOf("screen", { ...withoutPlace, place: "" });
    expect(blank.facts.size).toBe(layoutOf("screen", withoutPlace).facts.size);
  });

  it.each(POSTER_FORMAT_IDS)("holds the longest texts in %s", (formatId) => {
    const layout = layoutOf(formatId, {
      ...fields,
      headline: "Últimas plazas para inscribirse en marzo",
      lead: "x".repeat(120),
      edition: "x".repeat(20),
      place: "x".repeat(36),
      people: "x".repeat(20),
    });
    expect(layout.lead.top + layout.lead.height).toBeLessThanOrEqual(layout.facts.top);
    expect(layout.headline.lines).toBeLessThanOrEqual(2);
    expect(layout.headline.size * layout.headline.lines * 1.07).toBeLessThan(layout.bubble.height);
    for (const box of textBlocks(layout)) expect(inside(box, layout.safe)).toBe(true);
    for (const box of [layout.lead, layout.facts, layout.pill, layout.footer]) {
      expect(overlap(box, layout.qr)).toBe(false);
    }
    expect(overlap(layout.frame, layout.footer)).toBe(false);
    expect(layout.qr.width * layout.scale).toBeGreaterThan(290);
  });

  it.each(POSTER_FORMAT_IDS)("ends the edition tag of %s in the safe zone", (formatId) => {
    for (const edition of ["Quinta edición 2027", "WWWWWWWWWWWWWWWWWWWW"]) {
      const { tag, safe, badge } = layoutOf(formatId, { ...fields, edition });
      expect(inside(tag, safe)).toBe(true);
      expect(overlap(tag, badge)).toBe(false);
      const text = textWidth("interBold", edition.toUpperCase(), 0.01) * tag.size;
      expect(text + 84).toBeLessThanOrEqual(tag.width + 0.5);
    }
  });

  it.each(POSTER_FORMAT_IDS)("ends the web address of %s before the stamp", (formatId) => {
    const cta = "hackudc.gpul.org/inscrib";
    const { html } = compose(formatId, { ...fields, cta });
    const { pill, stamp } = layoutOf(formatId, { ...fields, cta });
    const size = Number(/id="cta" style="font-size:(\d+)px"/.exec(html)?.[1]);
    const end = pill.left + 28 + textWidth("interBold", cta) * size;
    expect(size).toBeGreaterThan(20);
    expect(end).toBeLessThan(stamp.x - stamp.r);
  });

  it.each([
    "Rexístrate agora",
    "Últimas prazas libres",
    "Agora",
    "Inscricións abertas xa",
    "WWWWWWWWWWWWWWWWWWWWWWWW",
  ])("keeps the stamp text «%s» inside its ring", (text) => {
    const { small, large } = fitStamp(text);
    const rows = [
      ...(small ? [{ ...small, height: small.size * 1.1, spacing: 0.04 }] : []),
      ...large.rows.map((row) => ({ text: row, size: large.size, height: large.size, spacing: 0 })),
    ];
    let y = -rows.reduce((sum, row) => sum + row.height, 0) / 2;
    for (const row of rows) {
      const edge = Math.abs(y + row.height / 2) + row.size * 0.36;
      const half = (textWidth("interBold", row.text, row.spacing) * row.size) / 2;
      expect(Math.hypot(half, edge)).toBeLessThan(64);
      y += row.height;
    }
    expect(rows.map((row) => row.text).join(" ")).toBe(text.toUpperCase());
  });

  it("never draws a code in a story, and Emilia is who speaks there", () => {
    const { html } = compose("story", { ...fields, qr: "https://hackudc.com" });
    expect(html).not.toContain('id="qr"');
    expect(html).not.toContain("shrimp.png");
    expect(html).toContain('id="cta"');
    const { emilia, bubble, tailInset } = posterLayout(CAMPAIGN_FORMATS.story, fields, false);
    const tip = bubble.left + bubble.width - tailInset + 95;
    expect(tip).toBeCloseTo(emilia.left + emilia.width / 2);
  });

  it("draws the stamp and the small label without a web address", () => {
    const { cta: _, ...rest } = fields;
    const { html } = compose("screen-vertical", { ...rest, qr: "https://hackudc.com" });
    expect(html).toContain('id="stamp"');
    expect(html).toMatch(/id="cta"[^>]*>Máis info en:</);
    expect(html).toContain('id="qr"');
  });

  it("draws the measured Inter texts without kerning, which can widen them", () => {
    const { html } = compose("screen");
    expect(html).toContain("#edition, #cta, #info-label, #stamp, .label { font-kerning: none; }");
  });

  it("asks only for the font weights the library loads", () => {
    const { html } = compose("screen");
    const asked = [...html.matchAll(/font: (\d00) /g)].map((match) => match[1]);
    const loaded = new Set(
      [...html.matchAll(/font-weight: (\d00); src/g)].map((match) => match[1]),
    );
    expect(asked.length).toBeGreaterThan(5);
    for (const weight of asked) expect(loaded).toContain(weight);
  });

  it("docks the square's QR code on the frame's edge, beside the text", () => {
    const layout = layoutOf("square");
    expect(layout.qr.left + layout.qr.width).toBeCloseTo(layout.frame.left + layout.frame.width);
    expect(layout.qr.top).toBeLessThan(layout.facts.top + layout.facts.height);
    expect(layout.facts.left + layout.facts.width).toBeLessThan(layout.qr.left);
  });

  it.each(POSTER_FORMAT_IDS)("stands Emilia on the streetlight in %s", (formatId) => {
    const { emilia, streetlight } = layoutOf(formatId);
    const feet = emilia.top + emilia.height;
    expect(Math.abs(feet - (streetlight.top + streetlight.height * 0.027))).toBeLessThan(6);
    expect(emilia.left).toBeGreaterThan(streetlight.left);
    expect(emilia.left + emilia.width).toBeLessThan(streetlight.left + streetlight.width);
  });

  it.each([
    ["the dates alone", { dates: "26 - 28 febrero 2027" }],
    ["a long place alone", { place: "Pazo da Ópera e dos Congresos" }],
    ["no facts", {}],
    ["every fact", fields],
  ])("stands Emilia under the words of the square with %s", (_, facts) => {
    const lead = "Un fin de semana para crear, aprender y conocer gente.";
    const given: Record<string, string> = { headline: "Open!", cta: "a.com", ...facts, lead };
    const layout = layoutOf("square", given);
    expect(overlap(layout.emilia, layout.lead)).toBe(false);
    expect(overlap(layout.emilia, layout.footer)).toBe(false);
    for (const [row, name] of (["place", "people", "dates", "duration"] as const)
      .filter((fact) => given[fact])
      .entries()) {
      const width = 54 + textWidth("arvoBold", given[name] ?? "") * layout.facts.size;
      const top = layout.facts.top + row * layout.facts.row;
      const words = { left: layout.facts.left, top, width, height: layout.facts.row };
      expect(overlap(layout.emilia, words)).toBe(false);
    }
  });

  it.each([
    "square",
    "story",
    "screen-vertical",
  ] as const)("keeps the frame and Emilia of %s where they are with every fact", (formatId) => {
    const { place: _place, people: _people, duration: _duration, ...few } = fields;
    const { frame, emilia } = layoutOf(formatId);
    expect(layoutOf(formatId, few)).toMatchObject({ frame, emilia });
  });

  it("ends the longest facts of a story before Emilia", () => {
    const { lead: _, ...words } = fields;
    const place = "M".repeat(36);
    const { facts, emilia } = posterLayout(CAMPAIGN_FORMATS.story, { ...words, place }, false);
    const end = facts.left + 74 + textWidth("arvoBold", place) * facts.size;
    expect(end).toBeLessThan(emilia.left);
  });

  it("sets the headline at the poster's size and shrinks it for a long word", () => {
    expect(headlineSize("¡INSCRIPCIONES ABIERTAS!", 780)).toBe(88);
    expect(headlineSize("HackUDC", 780)).toBe(90);
    expect(headlineSize("SUPERCALIFRAGILISTIC", 780)).toBeLessThan(65);
  });

  it("keeps the poster's sizes for the published text", () => {
    const { lead, facts } = layoutOf("screen");
    expect(lead.size).toBe(30);
    expect(facts.size).toBe(32);
  });

  it("refuses words the poster cannot hold", () => {
    expect(announcementTemplate.fieldMaxLength?.headline).toBe(40);
    expect(announcementTemplate.fieldMaxLength?.cta).toBe(24);
  });

  it("escapes every field and marks the language", () => {
    const { html } = compose("instagram-post");
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("Inscricións &lt;abertas&gt;!");
    expect(html).toContain("Demostra as túas habilidades &amp; conecta con empresas.");
    expect(html).not.toContain("<abertas>");
    expect(html).not.toContain("<script");
  });

  it("sets a closing parenthesis smaller and the stamp's first word small", () => {
    const { html } = compose("screen");
    expect(html).toContain("Facultade Informática <small>(UDC)</small>");
    expect(html).toMatch(/<small [^>]*>REXÍSTRATE<\/small><b [^>]*>AGORA<\/b>/);
  });

  it("shows each fact it was given with its icon, and only those", () => {
    const { html } = compose("square", { headline: "HackUDC", dates: "26-28 Feb", people: "500" });
    expect(html.match(/<li><svg/g)).toHaveLength(2);
    expect(html).toContain("<span>26-28 Feb</span>");
    expect(html).not.toContain("Facultade");
  });

  it("drops the optional parts it was not given", () => {
    const { html } = compose("story", { headline: "HackUDC 2027" });
    for (const id of ["edition", "lead", "facts", "pill", "stamp"]) {
      expect(html).not.toContain(`id="${id}"`);
    }
  });

  it("generates the QR code from the web address, or from its own field", () => {
    const { html } = compose("screen");
    expect(html).toMatch(/<div id="qr-code"[^>]*><svg [^>]*aria-label="QR"/);
    expect(html).toContain('fill="var(--brand-ink)" fill-rule="evenodd"');
    const own = compose("screen", { ...fields, qr: "https://hackudc.com/registro" }).html;
    expect(own).not.toBe(html);
  });

  it("leaves the QR card and the shrimp out without a link", () => {
    const { html, brand } = compose("square", { headline: "HackUDC" });
    expect(html).not.toContain('id="qr"');
    expect(html).not.toContain('id="shrimp"');
    expect(brand.sources().some((source) => source.includes("shrimp"))).toBe(false);
  });

  it("uses the poster's lockup and cast, and the logos of GPUL and MLH", () => {
    const { brand } = compose("screen");
    const art = brand.sources().filter((source) => !source.endsWith(".woff2"));
    expect(art.sort((a, b) => a.localeCompare(b))).toEqual([
      "brand:characters.emilia",
      "brand:characters.shrimp",
      "brand:illustrations.streetlight",
      "brand:logos.horizontal-cream",
      "brand:partners.gpul",
      "brand:partners.mlh",
    ]);
  });

  it("draws the collaborators it is given, by their number (#2207)", () => {
    const { html, brand } = compose("screen", fields, {
      collaborator10: logo("collaborator10"),
      collaborator2: logo("collaborator2"),
      collaborator1: logo("collaborator1"),
    });
    const sources = brand.sources();
    expect(sources.filter((source) => source.startsWith("input:"))).toEqual([
      "input:collaborator1",
      "input:collaborator2",
      "input:collaborator10",
    ]);
    expect(html.match(/id="collaborator-\d"/g)).toHaveLength(3);
  });

  it("leaves the label out when there are no collaborators", () => {
    const { html } = compose("screen");
    expect(html).toContain("Organiza:");
    expect(html).not.toContain("Colabora:");
  });

  it.each(POSTER_FORMAT_IDS)("gives GPUL alone a small card under the streetlight of %s", (id) => {
    const { html } = compose(id);
    const [, left, , width] = (
      /id="footer"[^>]*left:(-?\d+)px;top:(\d+)px;width:(\d+)px/.exec(html) ?? []
    ).map(Number) as [number, number, number, number];
    const { footer, streetlight } = posterLayout(CAMPAIGN_FORMATS[id], fields, id !== "story");
    const post = streetlight.left + streetlight.width * 0.35;
    expect(width).toBeLessThan(footer.width / 3);
    expect(left).toBeLessThan(post);
    expect(left + width).toBeGreaterThan(post);
    expect(html).not.toContain('id="divider"');
  });

  it("blends the white of a JPEG logo into the card, and only that", () => {
    const { html } = compose("screen", fields, {
      collaborator1: logo("collaborator1", "jpg"),
      collaborator2: logo("collaborator2"),
    });
    expect(html).toMatch(/id="collaborator-0" class="art opaque"/);
    expect(html).toMatch(/id="collaborator-1" class="art"/);
  });

  it.each(POSTER_FORMAT_IDS)("keeps twelve collaborators inside the card of %s", (formatId) => {
    const names = Array.from({ length: 12 }, (_, index) => `collaborator${index + 1}`);
    const images = Object.fromEntries(names.map((name) => [name, logo(name)]));
    const { html } = compose(formatId, fields, images);
    const { footer } = layoutOf(formatId);
    const boxes = [
      ...html.matchAll(
        /id="collaborator-\d+"[^>]*left:(-?\d+)px;top:(\d+)px;width:(\d+)px;height:(\d+)px/g,
      ),
    ].map(([, left, top, width, height]) => ({
      ...{ left: Number(left), top: Number(top) },
      ...{ width: Number(width), height: Number(height) },
    }));
    expect(boxes).toHaveLength(12);
    for (const box of boxes) expect(inside(box, footer)).toBe(true);
  });

  it("ends with the frame it starts on, so screens can loop it", () => {
    const { html } = compose("screen");
    expect(html).toContain("#stage { animation: out 600ms ease-in 7.2s forwards; }");
    // Emilia's sway ends where it started.
    expect(html).toContain(
      "animation: fade 600ms linear 300ms both, sway 2.8s ease-in-out 1.6s 2;",
    );
    // Whatever has no entrance of its own fades in, so the first frame is the empty sky.
    expect(html).toContain(":where(#stage > *) { animation: fade 600ms linear 300ms both; }");
  });
});
