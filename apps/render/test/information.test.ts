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
import { informationTemplate } from "../src/templates/information.js";
import {
  fitGrid,
  type InformationLayout,
  informationLayout,
  itemsOf,
  TEXT,
} from "../src/templates/information-layout.js";
import { fontWeights } from "./layout-checks.js";
import { standInFiles } from "./stand-in-art.js";

const fields = {
  headline: "Premios <2027>",
  lead: "Tres premios & un reto.",
  item1: "Primeiro & único",
  item1Detail: "Para o mellor proxecto",
  item1Figure: "1.500 €",
  item2: "Segundo premio",
  item2Figure: "900 €",
  item3: "Mellor novato",
  item3Detail: "Se é o teu <primeiro> hackathon",
  edition: "5ª edición",
  infoLabel: "Máis info en:",
  cta: "www.hackudc.com",
};

const maximum = informationTemplate.fieldMaxLength ?? {};
/** Every text field filled to its maximum by `text`. */
const filled = (text: (max: number, name: string) => string): Record<string, string> =>
  Object.fromEntries(Object.entries(maximum).map(([name, max]) => [name, text(max, name)]));
const cut = (text: string, max: number) => text.repeat(9).slice(0, max).trim().padEnd(max, "o");
const longest = filled((max, name) =>
  name.endsWith("Figure") ? "1.500 €" : cut("Todo o que tes que levar preparado de casa ", max),
);
const widest = filled((max) => "W".repeat(max));
const only = (count: number) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [`item${index + 1}`, `Punto ${index + 1}`]),
  );
const { cta: _cta, infoLabel: _label, ...noAddress } = fields;

const TEXTS: Record<string, Record<string, string>> = {
  usual: fields,
  longest,
  widest,
  "two bare points": { headline: "Ola!", ...only(2) },
  "five points": { ...fields, ...only(5) },
  "no address": noAddress,
  "only the label": { ...noAddress, infoLabel: "Máis info en Instagram" },
  "a drawing": { ...longest, illustration: "crab" },
  "a wide drawing": { ...fields, illustration: "bus" },
};
const PHOTOS = { "no photo": null, "a photo": [1200, 800], "a tall photo": [500, 1500] } as const;
const LINK: CampaignFormat = {
  width: 1200,
  height: 627,
  safe: { top: 40, right: 60, bottom: 40, left: 60 },
};
const FORMATS = [...Object.entries(CAMPAIGN_FORMATS), ["1200x627", LINK]] as [
  string,
  CampaignFormat,
][];

const sized = (photo: readonly [number, number] | null) =>
  photo && { width: photo[0], height: photo[1] };
const CASES = FORMATS.flatMap(([name, format]) =>
  Object.entries(TEXTS).flatMap(([text, input]) =>
    Object.entries(PHOTOS).map(([with_, photo]) => ({
      name,
      format,
      text,
      input,
      with_,
      photo: sized(photo),
    })),
  ),
);

function compose(
  input: Record<string, string> = fields,
  format: CampaignFormat = CAMPAIGN_FORMATS.screen,
  photo: { width: number; height: number } | null = null,
) {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", files: standInFiles("/brand") });
  const images: Record<string, BrandAsset> = photo
    ? {
        photo: {
          source: { from: "input", name: "photo", path: "/tmp/photo.png", type: "png" },
          ...photo,
        },
      }
    : {};
  const html = informationTemplate.compose({
    formatId: "screen",
    format,
    locale: "gl",
    fields: input,
    images,
    brand,
  });
  return { html, brand };
}

const inside = (box: Box, area: Box) =>
  box.left >= area.left - 0.5 &&
  box.top >= area.top - 0.5 &&
  box.left + box.width <= area.left + area.width + 0.5 &&
  box.top + box.height <= area.top + area.height + 0.5;

// The drawings stand on the cornice: two units is touching.
const overlap = (a: Box, b: Box) =>
  a.left < b.left + b.width - 2.5 &&
  b.left < a.left + a.width - 2.5 &&
  a.top < b.top + b.height - 2.5 &&
  b.top < a.top + a.height - 2.5;

function blocks(layout: InformationLayout, input: Record<string, string>): [string, Box][] {
  const { lockup, tag, title, facade, scene, lead, qr, pill } = layout;
  const all: [string, Box | null | false | undefined][] = [
    ["lockup", lockup],
    ["title", title],
    ["facade", facade.box],
    ["photo", scene.photo],
    ["illustration", scene.illustration],
    ["tag", Boolean(input.edition) && tag],
    ["lead", Boolean(input.lead) && lead],
    ["qr", Boolean(input.qr ?? input.cta) && qr],
    ["pill", Boolean(input.cta ?? input.infoLabel) && pill],
  ];
  return all.filter((entry): entry is [string, Box] => Boolean(entry[1]));
}

const fontSize = (html: string, id: string) =>
  Number(new RegExp(`id="${id}"[^>]*font-size:([\\d.]+)px`).exec(html)?.[1]);

// #1420: an informative post with 2 to 6 points.
describe("information template", () => {
  it.each(CASES)("keeps the blocks of $name apart and in the safe zone: $text, $with_", ({
    format,
    input,
    photo,
  }) => {
    const layout = informationLayout(format, input, photo);
    const drawn = blocks(layout, input);
    for (const [index, [name, box]] of drawn.entries()) {
      expect(inside(box, layout.safe), name).toBe(true);
      expect(Math.min(box.width, box.height), name).toBeGreaterThan(14);
      for (const [other, second] of drawn.slice(index + 1)) {
        expect(overlap(box, second), `${name} and ${other}`).toBe(false);
      }
    }
  });

  it.each(CASES)("fits every text of $name in its block: $text, $with_", ({
    format,
    input,
    photo,
  }) => {
    const layout = informationLayout(format, input, photo);
    const { grid, top, base } = layout.facade;
    const { items } = layout;
    expect(grid.panes).toHaveLength(items.length);
    for (const [index, pane] of grid.panes.entries()) {
      const { heading, detail, figure } = items[index] as (typeof items)[number];
      const { above } = grid.figure;
      const room = pane.textWidth;
      const headingSize = grid.size * 1.35;
      const words = (text: string) => text.split(/\s+/);
      for (const word of words(heading)) {
        expect(textWidth("arvoBold", word) * headingSize).toBeLessThanOrEqual(room);
      }
      for (const word of words(detail)) {
        expect(textWidth("interRegular", word) * grid.size).toBeLessThanOrEqual(room);
      }
      const lines = (font: "arvoBold" | "interRegular", text: string, size: number) =>
        text ? wrappedLines(font, text, { size, room }) : 0;
      const height =
        lines("arvoBold", heading, headingSize) * headingSize * 1.12 +
        lines("interRegular", detail, grid.size) * grid.size * 1.28 +
        (above && figure ? grid.figure.size * 1.05 : 0);
      expect(height).toBeLessThanOrEqual(pane.height - 8);
      const figureWidth = textWidth("interBold", figure) * grid.figure.size;
      const beside = above ? 0 : figureWidth + (figure ? grid.gap : 0);
      expect(above ? figureWidth : 0).toBeLessThanOrEqual(room);
      expect(2 * grid.pad + grid.disc + grid.gap + room + beside).toBeLessThanOrEqual(
        pane.width + 0.5,
      );
      expect(pane.top).toBeGreaterThanOrEqual(top.top + top.height);
      expect(pane.top + pane.height).toBeLessThanOrEqual(base.top + 0.5);
      for (const other of grid.panes.slice(index + 1)) expect(overlap(pane, other)).toBe(false);
    }
    for (const word of (input.headline ?? "").toUpperCase().split(/\s+/)) {
      expect(textWidth("arvoBold", word) * layout.title.size).toBeLessThanOrEqual(
        layout.title.width,
      );
    }
    if (input.lead) {
      const { size, height, width } = layout.lead;
      const lines = wrappedLines("interRegular", input.lead, { size, room: width });
      expect(lines * size * 1.36).toBeLessThanOrEqual(height);
      expect(textWidth("interRegular", input.lead) * size).toBeLessThanOrEqual(width * lines);
    }
    const address = input.cta ?? input.infoLabel;
    if (address) {
      const { html } = compose(input, format, photo);
      expect(textWidth("interBold", address) * fontSize(html, "cta")).toBeLessThanOrEqual(
        layout.pill.width - 56,
      );
    }
  });

  it.each(
    CAMPAIGN_FORMAT_IDS.flatMap((id) =>
      Object.entries(PHOTOS).map(([name, photo]) => ({ id, name, photo })),
    ),
  )("sets no text of $id under 20 px with six points at their longest and $name", ({
    id,
    photo,
  }) => {
    const format = CAMPAIGN_FORMATS[id];
    const layout = informationLayout(format, longest, sized(photo));
    const { html } = compose(longest, format, sized(photo));
    const sizes = {
      headline: layout.title.size,
      edition: layout.tag.size,
      points:
        layout.facade.grid.size * (layout.items.some(({ detail }) => detail) ? 1 : TEXT.heading),
      lead: layout.lead.size,
      infoLabel: fontSize(html, "info-label"),
      cta: fontSize(html, "cta"),
    };
    for (const [name, size] of Object.entries(sizes)) {
      expect(size * layout.scale, name).toBeGreaterThanOrEqual(20);
    }
  });

  it.each(FORMATS)("gives two points of %s larger text than six", (_, format) => {
    const size = (count: number) => {
      const points = Object.fromEntries(
        Array.from({ length: count }, (_, index) => [
          [`item${index + 1}`, "Trae o teu portátil"],
          [`item${index + 1}Detail`, "Hai regretas en todas as mesas"],
        ]).flat(),
      );
      const layout = informationLayout(format, { ...fields, ...points }, null);
      return layout.facade.grid.size * layout.scale;
    };
    // The shortest format keeps six readable by giving up their details.
    const short = format.height < 650;
    if (short) expect(size(2)).toBeGreaterThanOrEqual(size(6));
    else expect(size(2)).toBeGreaterThan(size(6));
  });

  it("leaves the details out of a link preview only when they would not be read", () => {
    const format = CAMPAIGN_FORMATS["link-preview"];
    const details = (input: Record<string, string>) =>
      informationLayout(format, input).items.map(({ detail }) => detail);
    expect(details(fields)).toEqual(itemsOf(fields).map(({ detail }) => detail));
    expect(details(longest)).toEqual(Array(6).fill(""));
    const { item1: _heading, ...onlyDetail } = longest;
    expect(details(onlyDetail)[0]).toBe(longest.item1Detail);
  });

  it("puts points in two columns when they read larger, an odd last one across both", () => {
    const five = itemsOf(only(5));
    const flat = fitGrid(five, { left: 0, top: 0, width: 1000, height: 240 }, 50).panes;
    expect(new Set(flat.map(({ left }) => left)).size).toBe(2);
    expect(flat.at(-1)?.width).toBe(1000);
    const upright = fitGrid(five, { left: 0, top: 0, width: 400, height: 900 }, 50).panes;
    expect(new Set(upright.map(({ left }) => left)).size).toBe(1);
  });

  it("numbers the points in order and shows one that only has a detail or a figure", () => {
    const input = {
      headline: "Ola",
      item1: "Un",
      item2: "Dous",
      item4Detail: "Solto",
      item6Figure: "9 %",
    };
    expect(itemsOf(input)).toHaveLength(4);
    const { html } = compose(input);
    expect([...html.matchAll(/<i [^>]*>(\d)<\/i>/g)].map((match) => match[1])).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
    expect(html).toContain(">Solto</p>");
    expect(html).toContain(">9 %</b>");
  });

  it("escapes every field and marks the language", () => {
    const { html } = compose();
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("Premios &lt;2027&gt;");
    expect(html).toContain("Tres premios &amp; un reto.");
    expect(html).toContain("Primeiro &amp; único");
    expect(html).toContain("Se é o teu &lt;primeiro&gt; hackathon");
    expect(html).not.toContain("<script");
  });

  it("draws the illustration the request names, from a closed list", () => {
    const names = informationTemplate.fieldValues?.illustration ?? [];
    expect(names).toEqual(["lighthouse", "compass", "crab", "shrimp", "seagull", "bus"]);
    for (const name of names) {
      expect(compose({ ...fields, illustration: name }).html).toContain(`class="hop ${name}"`);
    }
    expect(compose().html).toContain('class="hop lighthouse"');
  });

  it.each([
    "instagram-post",
    "story",
    "screen-vertical",
  ] as const)("sets four usual points of %s at 30 px or more", (id) => {
    const points = Object.fromEntries(
      [1, 2, 3, 4].flatMap((number) => [
        [`item${number}`, "Segundo premio"],
        [`item${number}Detail`, "Para o segundo proxecto"],
        [`item${number}Figure`, "900 €"],
      ]),
    );
    const layout = informationLayout(CAMPAIGN_FORMATS[id], { ...fields, ...points });
    expect(layout.facade.grid.size * layout.scale).toBeGreaterThanOrEqual(30);
  });

  it.each(
    FORMATS,
  )("shows the photo whole in %s, and a drawing with it only when asked", (_, format) => {
    const photo = { width: 1200, height: 800 };
    const alone = informationLayout(format, fields, photo).scene;
    const box = alone.photo as Box;
    expect(box.width / box.height).toBeCloseTo(1.5);
    expect(alone.illustration).toBeNull();
    const asked = informationLayout(format, { ...fields, illustration: "compass" }, photo).scene;
    expect(asked.photo).not.toBeNull();
    expect(asked.illustration).not.toBeNull();
    const { html, brand } = compose(fields, format, photo);
    expect(html).toContain('id="photo"');
    expect(html).toContain("object-fit: contain");
    expect(brand.sources()).toContain("input:photo");
  });

  it("draws the QR code from its own field or the web address, and only then", () => {
    expect(compose().html).toContain('id="qr-code"');
    expect(compose(noAddress).html).not.toContain('id="qr-code"');
    expect(compose({ ...noAddress, qr: "https://hackudc.com" }).html).toContain('id="qr-code"');
  });

  it("asks only for the font weights the library loads", () => {
    const { loaded, asked } = fontWeights(compose().html);
    expect(asked.length).toBeGreaterThan(8);
    for (const weight of asked) expect(loaded).toContain(weight);
  });

  it("takes away all that came in before the last frame, so screens can loop it", () => {
    const { html } = compose({ ...fields, ...only(6) });
    const ends = [
      ...html.matchAll(/(\d+)ms (?:linear|cubic-bezier\([^)]*\)) ([\d.]+)s forwards/g),
    ].map(([, length, start]) => Number(length) / 1000 + Number(start));
    expect(ends.length).toBeGreaterThan(4);
    for (const end of ends) expect(end).toBeLessThanOrEqual(9.9);
    // The last window is lit well before the still.
    const lit = [...html.matchAll(/animation-delay:(\d+)ms/g)].map((match) => Number(match[1]));
    expect(lit).toHaveLength(6);
    expect(Math.max(...lit) + 600).toBeLessThan(informationTemplate.stillAtSeconds * 1000);
  });
});
