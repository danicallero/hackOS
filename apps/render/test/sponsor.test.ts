import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormat,
} from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { Box } from "../src/blocks/poster.js";
import { textWidth, wrappedLines } from "../src/blocks/text-fit.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { type BrandAsset, BrandStage } from "../src/brand/library.js";
import {
  fitLogo,
  packageName,
  type SponsorLayout,
  sponsorLayout,
  sponsorTemplate,
} from "../src/templates/sponsor.js";

const fields = {
  headline: "Benvido, <patrocinador>!",
  sponsor: "Nimbora & Fillas",
  package: "admin",
  lead: "Nimbora únese a HackUDC 2027 cun reto & un stand.",
  edition: "5ª edición",
  infoLabel: "Máis info en:",
  cta: "www.hackudc.com",
};

/** Every field at its maximum length, in plain words and in the widest letters. */
const longest = {
  words: {
    headline: "Dámoslle a benvida ao noso patrocinador!",
    sponsor: "Wolfram Maquinaria e Montaxes Galaicos S",
    package: "organización",
    lead: "Wolfram Maquinaria e Montaxes Galaicos achega un reto con premio, un stand no vestíbulo e mentores para acompañarte todo o fin de semana 27",
    edition: "Quinta edición",
    infoLabel: "Coñece máis cousas aquí:",
    cta: "hackudc.gpul.org/patroci",
    qr: `https://hackudc.com/${"a".repeat(100)}`,
  },
  wide: Object.fromEntries(
    Object.entries(sponsorTemplate.fieldMaxLength ?? {}).map(([name, max]) => [
      name,
      "W".repeat(max),
    ]),
  ),
};

const LINK_PREVIEW: CampaignFormat = {
  width: 1200,
  height: 627,
  safe: { top: 40, right: 60, bottom: 40, left: 60 },
};
const FORMATS: [string, CampaignFormat][] = [
  ...CAMPAIGN_FORMAT_IDS.map((id): [string, CampaignFormat] => [id, CAMPAIGN_FORMATS[id]]),
  ["1200 × 627", LINK_PREVIEW],
];
const INPUTS: [string, Record<string, string>][] = [
  ["usual texts", fields],
  ["longest texts", longest.words],
  ["widest letters", longest.wide],
  ["no optional field", { headline: "Welcome!", sponsor: "Nimbora" }],
  ["no link", { headline: "Welcome!", sponsor: "Nimbora", lead: fields.lead }],
  ["only the label", { headline: "Welcome!", sponsor: "Nimbora", infoLabel: "Stand 4" }],
];
const CASES = FORMATS.flatMap(([name, format]) =>
  INPUTS.map(([text, input]) => ({ name, format, text, input })),
);

const logo = (width: number, height: number): BrandAsset => ({
  source: { from: "input", name: "logo", path: "/tmp/logo.png", type: "png" },
  width,
  height,
});

function compose(
  input: Record<string, string> = fields,
  format: CampaignFormat = CAMPAIGN_FORMATS.screen,
) {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", brandDir: "/brand" });
  const html = sponsorTemplate.compose({
    formatId: "screen",
    format,
    locale: "gl",
    fields: input,
    images: { logo: logo(1800, 360) },
    brand,
  });
  return { html, brand };
}

const inside = (box: Box, area: Box) =>
  box.left >= area.left - 0.5 &&
  box.top >= area.top - 0.5 &&
  box.left + box.width <= area.left + area.width + 0.5 &&
  box.top + box.height <= area.top + area.height + 0.5;

const overlap = (a: Box, b: Box) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

/** The blocks that are drawn with these fields and must not touch each other. */
function blocks(layout: SponsorLayout, input: Record<string, string>): Record<string, Box> {
  const { lockup, tag, bubble, folder, lead, qr, pill } = layout;
  return {
    lockup,
    bubble,
    folder: folder.box,
    ...(input.edition && { tag }),
    ...(input.lead && { lead }),
    ...((input.qr ?? input.cta) && { qr }),
    ...((input.cta ?? input.infoLabel) && { pill }),
  };
}

const fontSize = (html: string, id: string) =>
  Number(new RegExp(`id="${id}"[^>]*font-size:(\\d+)px`).exec(html)?.[1]);

// #1420: the welcome of one sponsor.
describe("sponsor template", () => {
  it.each([
    ["screen", "wide"],
    ["x-landscape", "wide"],
    ["square", "side"],
    ["instagram-post", "stack"],
    ["story", "stack"],
    ["screen-vertical", "stack"],
  ] as const)("lays %s out as %s", (formatId, arrangement) => {
    expect(sponsorLayout(CAMPAIGN_FORMATS[formatId], fields).arrangement).toBe(arrangement);
  });

  it.each(CASES)("keeps the blocks of $name apart and in the safe zone with $text", ({
    format,
    input,
  }) => {
    const layout = sponsorLayout(format, input);
    const drawn = Object.entries(blocks(layout, input));
    for (const [index, [name, box]] of drawn.entries()) {
      expect(inside(box, layout.safe), name).toBe(true);
      for (const [other, second] of drawn.slice(index + 1)) {
        expect(overlap(box, second), `${name} and ${other}`).toBe(false);
      }
    }
    for (const character of [layout.octopus, layout.crab, layout.scallop]) {
      expect(inside(character, layout.safe)).toBe(true);
      for (const [name, box] of drawn) {
        if (name !== "folder") expect(overlap(character, box), name).toBe(false);
      }
    }
  });

  it.each(CASES)("fits every text of $name in its block with $text", ({ format, input }) => {
    const layout = sponsorLayout(format, input);
    const { html } = compose(input, format);
    const { name, tab } = layout.folder;
    const width = (text: string, size: number) => textWidth("interBold", text) * size;

    expect(layout.headline.lines).toBeLessThanOrEqual(2);
    const longestWord = (text = "") =>
      Math.max(...text.split(/\s+/).map((word) => textWidth("arvoBold", word)));
    expect(longestWord(input.headline?.toUpperCase()) * layout.headline.size).toBeLessThanOrEqual(
      layout.bubble.width - 260,
    );
    expect(longestWord(input.sponsor) * name.size).toBeLessThanOrEqual(name.width);
    expect(name.lines).toBeLessThanOrEqual(2);
    expect(name.lines * name.size * 1.1).toBeLessThanOrEqual(name.height - 36);
    if (input.package) {
      expect(width(`<${input.package}>`, tab.size) + 72).toBeLessThanOrEqual(tab.width + 0.5);
      expect(tab.width).toBeLessThan(layout.folder.back.width * 0.7);
    }
    if (input.lead) {
      const { size, height, width: room } = layout.lead;
      const lines = wrappedLines("interRegular", input.lead, { size, room });
      expect(lines * size * 1.36).toBeLessThanOrEqual(height);
      expect(textWidth("interRegular", input.lead) * size).toBeLessThanOrEqual(room * lines);
    }
    const address = input.cta ?? input.infoLabel;
    if (address) {
      expect(width(address, fontSize(html, "cta"))).toBeLessThanOrEqual(layout.pill.width - 56);
    }
  });

  it.each(
    CAMPAIGN_FORMAT_IDS,
  )("sets no text of %s under 20 px, not even the longest", (formatId) => {
    const format = CAMPAIGN_FORMATS[formatId];
    const layout = sponsorLayout(format, longest.words);
    const { html } = compose(longest.words, format);
    const sizes = {
      headline: layout.headline.size,
      edition: layout.tag.size,
      sponsor: layout.folder.name.size,
      package: layout.folder.tab.size,
      lead: layout.lead.size,
      infoLabel: fontSize(html, "info-label"),
      cta: fontSize(html, "cta"),
    };
    for (const [name, size] of Object.entries(sizes)) {
      expect(size * layout.scale, name).toBeGreaterThanOrEqual(20);
    }
  });

  it.each(FORMATS)("holds a logo of any shape whole and clear of the edges in %s", (_, format) => {
    const { folder } = sponsorLayout(format, fields);
    for (const [width, height] of [
      [1800, 360],
      [900, 900],
      [500, 1200],
      [4000, 100],
      [40, 40],
    ] as const) {
      const placed = fitLogo({ width, height }, folder.logoAreas);
      expect(placed.width / placed.height).toBeCloseTo(width / height);
      const clear = {
        left: folder.sheet.left + 36,
        top: folder.sheet.top + 36,
        width: folder.sheet.width - 72,
        height: folder.cover.open - 36 - (folder.sheet.top + 36),
      };
      expect(inside(placed, clear)).toBe(true);
      const tab = {
        left: folder.back.left + 14,
        top: folder.cover.open - 80,
        width: folder.tab.width + 44,
        height: 80,
      };
      expect(overlap(placed, tab)).toBe(false);
    }
  });

  it("hides the sheet in the closed folder", () => {
    for (const { format, input } of CASES) {
      const { sheet, cover, back } = sponsorLayout(format, input).folder;
      const down = cover.closed - sheet.top + 12;
      expect(sheet.top + down).toBeGreaterThan(cover.closed);
      expect(sheet.top + sheet.height + down).toBeLessThan(back.top + back.height - 12);
    }
  });

  it("writes the package as a code tag, escaped, with or without its brackets", () => {
    for (const value of ["root", "<root>", "</root>"]) {
      const { html } = compose({ ...fields, package: value });
      expect(packageName(value)).toBe("root");
      expect(html).toContain("<i>&lt;</i>root<i>&gt;</i>");
      expect(html).toContain("#tab { fill: #bf2100; }");
    }
    expect(compose({ ...fields, package: "Admin" }).html).toContain("#tab { fill: #141244; }");
  });

  it("gives a package it does not know the red tab, and no tag without one", () => {
    const { html } = compose({ ...fields, package: "amigo" });
    expect(html).toContain("<i>&lt;</i>amigo<i>&gt;</i>");
    expect(html).toContain("#tab { fill: #bf2100; }");
    const { package: _, ...rest } = fields;
    expect(compose(rest).html).not.toContain('id="package"');
    expect(compose({ ...fields, package: "<>" }).html).not.toContain('id="package"');
  });

  it("puts the logo on white, or on navy when the request says so", () => {
    expect(compose().html).toContain('class="sheet light"');
    expect(compose({ ...fields, logoSurface: "dark" }).html).toContain('class="sheet dark"');
    expect(sponsorTemplate.fieldValues?.logoSurface).toEqual(["light", "dark"]);
  });

  it("escapes every field and marks the language", () => {
    const { html } = compose();
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("Benvido, &lt;patrocinador&gt;!");
    expect(html).toContain("Nimbora &amp; Fillas");
    expect(html).toContain("cun reto &amp; un stand.");
    expect(html).not.toContain("<script");
  });

  it("draws the QR code from its own field or the web address, and only then", () => {
    expect(compose().html).toContain('id="qr-code"');
    const { cta: _, ...noAddress } = fields;
    expect(compose(noAddress).html).not.toContain('id="qr-code"');
    expect(compose(noAddress).html).toMatch(/id="cta"[^>]*>Máis info en:</);
    expect(compose({ ...noAddress, qr: "https://hackudc.com" }).html).toContain('id="qr-code"');
  });

  it("asks only for the font weights the library loads", () => {
    const { html } = compose();
    const loaded = new Set(
      [...html.matchAll(/font-weight: (\d00); src/g)].map((match) => match[1]),
    );
    const asked = [...html.matchAll(/font(?:: |-weight: )(\d00)[ ;]/g)].map((match) => match[1]);
    expect(asked.length).toBeGreaterThan(8);
    for (const weight of asked) expect(loaded).toContain(weight);
  });

  it("uses the 2027 cast and the sponsor's logo", () => {
    const art = compose()
      .brand.sources()
      .filter((source) => !source.endsWith(".woff2"));
    expect(art.sort((a, b) => a.localeCompare(b))).toEqual([
      "brand-dir:characters/crab-laptop.png",
      "brand-dir:characters/octopus.png",
      "brand-dir:characters/scallop.png",
      "brand-dir:illustrations/gallery-1.svg",
      "brand-dir:illustrations/streetlight.svg",
      "brand-dir:logos/hackudc-2027-horizontal-cream.svg",
      "input:logo",
    ]);
  });

  it("closes the folder on the frame it opened from, so screens can loop it", () => {
    const { html } = compose();
    const closed = /@keyframes open \{ from \{ (d: path\("[^"]+"\);)/.exec(html)?.[1];
    expect(closed).toBeDefined();
    expect(html).toContain(`@keyframes close { to { ${closed}`);
    // Whatever enters also leaves, and everything has ended before the last frame.
    const ends = [
      ...html.matchAll(/(\d+)ms (?:linear|cubic-bezier\([^)]*\)) ([\d.]+)s forwards/g),
    ].map(([, length, start]) => Number(length) / 1000 + Number(start));
    expect(ends.length).toBeGreaterThan(8);
    for (const end of ends) expect(end).toBeLessThanOrEqual(7.9);
  });
});
