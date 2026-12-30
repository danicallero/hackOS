import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormat,
} from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { Box } from "../src/blocks/poster.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { type BrandAsset, BrandStage } from "../src/brand/library.js";
import {
  type ActivityLayout,
  activityLayout,
  activityTemplate,
} from "../src/templates/activity.js";
import { inside, overlap } from "./layout-checks.js";
import {
  endsOfMotion,
  expectApart,
  expectFits,
  FORMATS,
  fontSize,
  unloadedWeights,
  widest,
} from "./scene-checks.js";
import { standInFiles } from "./stand-in-art.js";

const fields = {
  title: "Contenedores <desde> cero",
  kind: "Taller",
  day: "Sábado 27",
  time: "17:30",
  place: "Laboratorio 1.2 & patio",
  speaker: "Ana Ferreiro",
  role: "Ingeniera de plataforma, Nimbora",
  lead: "Trae el portátil: saldrás con tu primera imagen en marcha.",
  edition: "5ª edición",
  infoLabel: "Programa en:",
  cta: "www.hackudc.com",
};
const needed = { title: "Dinner", day: "Friday 26", time: "21:30", place: "Cafeteria" };
const longest = {
  title: "Como construír unha estación de satélites dende a facultade!",
  kind: "Mesa redonda aberta!",
  day: "Mércores 26 de feb",
  time: "19:00 - 20:30",
  place: "Salón de actos da Facultade, UDC",
  speaker: "Maximiliana Montenegro Vilariño Gil",
  role: "Responsable de infraestrutura e operacións, UDCs",
  lead: "Escoitaremos en directo o seu paso sobre A Coruña e montaremos unha antena con material reciclado.",
  edition: "Quinta edición",
  infoLabel: "Coñece máis cousas aquí:",
  cta: "hackudc.gpul.org/horario",
};
const INPUTS: [string, Record<string, string>][] = [
  ["usual texts", fields],
  ["longest texts", longest],
  ["widest letters", widest(activityTemplate)],
  ["only what it needs", needed],
  ["a speaker without a role", { ...needed, speaker: fields.speaker }],
  ["no link", { ...needed, lead: fields.lead }],
  ["only the label", { ...needed, infoLabel: "Stand 4", lead: fields.lead }],
];
const CASES = FORMATS.flatMap(([name, format]) =>
  INPUTS.flatMap(([text, input]) =>
    [true, false].map((photo) => ({ name, format, text, input, photo })),
  ),
);

const PHOTO: BrandAsset = {
  source: { from: "input", name: "photo", path: "/tmp/photo.png", type: "png" },
  width: 800,
  height: 1000,
};

function compose(
  input: Record<string, string> = fields,
  format: CampaignFormat = CAMPAIGN_FORMATS.screen,
  photo = true,
) {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", files: standInFiles("/brand") });
  const images: Record<string, BrandAsset> = photo ? { photo: PHOTO } : {};
  const html = activityTemplate.compose({
    formatId: "screen",
    format,
    locale: "gl",
    fields: input,
    images,
    brand,
  });
  return { html, brand };
}

function blocks(layout: ActivityLayout, input: Record<string, string>): Record<string, Box> {
  return {
    lockup: layout.lockup,
    ticket: layout.ticket.box,
    ...(input.edition && { tag: layout.tag }),
    ...(input.lead && { lead: layout.lead }),
    ...((input.cta ?? input.infoLabel) && { pill: layout.pill }),
  };
}

// #1420: one activity of the event.
describe("activity template", () => {
  it("shows the role when the speaker is blank", () => {
    const { html } = compose({ ...needed, speaker: "", role: fields.role });
    expect(html).toContain('id="role"');
    expect(html).not.toContain('id="octopus"');
  });

  it("measures its words in the whole units they are drawn in", () => {
    for (const [, format] of FORMATS) {
      const { title } = activityLayout(format, fields, false).ticket.body;
      expect(Number.isInteger(title.width)).toBe(true);
    }
  });

  it.each([
    ["screen", "wide", "x"],
    ["x-landscape", "wide", "x"],
    ["square", "side", "x"],
    ["instagram-post", "stack", "y"],
    ["story", "stack", "y"],
    ["screen-vertical", "stack", "y"],
  ] as const)("lays %s out as %s", (id, arrangement, axis) => {
    const layout = activityLayout(CAMPAIGN_FORMATS[id], fields, true);
    expect(layout.arrangement).toBe(arrangement);
    expect(layout.ticket.axis).toBe(axis);
  });

  it("is tested with texts its limits accept", () => {
    for (const [name, max] of Object.entries(activityTemplate.fieldMaxLength ?? {})) {
      const length = (longest as Record<string, string>)[name]?.length ?? 0;
      expect(length, name).toBeLessThanOrEqual(max);
      expect(length, name).toBeGreaterThan(0.85 * max);
    }
  });

  it.each(CASES)("keeps the blocks of $name apart and in the safe zone with $text, photo $photo", ({
    format,
    input,
    photo,
  }) => {
    const layout = activityLayout(format, input, photo);
    const drawn = blocks(layout, input);
    expectApart(drawn, layout.safe);
    const { ticket: _, ...others } = drawn;
    for (const drawing of [layout.laptop, layout.gull]) {
      for (const [name, box] of Object.entries(others)) {
        if (drawing) expect(overlap(drawing, box), name).toBe(false);
      }
    }
  });

  it.each(CASES)("fits every text of $name in its block with $text, photo $photo", ({
    format,
    input,
    photo,
  }) => {
    const layout = activityLayout(format, input, photo);
    const { stub, body } = layout.ticket;
    expectFits("interBold", stub.day, 1);
    expectFits("arvoBold", stub.time);
    expectFits("arvoBold", stub.place, 2);
    expectFits("arvoBold", body.title);
    expectFits("interBold", body.speaker);
    expectFits("interRegular", body.role);
    expectFits("interRegular", layout.lead.fitted);
    expect(stub.day.height + stub.time.height + stub.place.height + 28 + 60).toBeLessThanOrEqual(
      stub.box.height,
    );
    expect(stub.place.width + stub.place.size * 1.3).toBeLessThanOrEqual(stub.box.width - 95);
    expect(body.speaker.height + body.role.height).toBeLessThanOrEqual(body.row);
    expect((body.kind ? 58 + 24 : 0) + body.title.height + 24 + body.row).toBeLessThanOrEqual(
      body.box.height - body.padding.top - body.padding.bottom + 0.5,
    );
    expect(body.kind?.width ?? 0).toBeLessThanOrEqual(body.box.width - 2 * body.padding.x + 0.5);
    if (input.lead) {
      expect(layout.lead.fitted.height).toBeLessThanOrEqual(layout.lead.height);
    }
  });

  it.each(CAMPAIGN_FORMAT_IDS)("sets no text of %s under 20 px, not even the longest", (id) => {
    const layout = activityLayout(CAMPAIGN_FORMATS[id], longest, true);
    const { html } = compose(longest, CAMPAIGN_FORMATS[id]);
    for (const text of [
      "edition",
      "day",
      "time",
      "where",
      "place",
      "kind",
      "title",
      "speaker",
      "role",
      "lead",
      "info-label",
      "cta",
    ]) {
      expect(fontSize(html, text) * layout.scale, text).toBeGreaterThanOrEqual(20);
    }
  });

  it.each(CAMPAIGN_FORMAT_IDS)("makes the time the largest text of %s", (id) => {
    const { stub, body } = activityLayout(CAMPAIGN_FORMATS[id], fields, true).ticket;
    for (const other of [stub.day, stub.place, body.title, body.speaker]) {
      expect(stub.time.size).toBeGreaterThan(1.5 * other.size);
    }
  });

  it.each([
    "screen",
    "x-landscape",
    "link-preview",
    "story",
  ] as const)("gives the title of %s the room a photo would take", (id) => {
    const at = (photo: boolean) => activityLayout(CAMPAIGN_FORMATS[id], fields, photo).ticket.body;
    expect(at(false).title.size).toBeGreaterThan(at(true).title.size);
  });

  it("shows whatever is given about the speaker, and the mascots when nothing is", () => {
    const octopus = 'id="octopus"';
    expect(compose(needed, undefined, false).html).toContain(octopus);
    const alone = compose(needed).html;
    expect(alone).toContain('id="photo"');
    expect(alone).not.toContain(octopus);
    const role = compose({ ...needed, role: "Nimbora" }, undefined, false).html;
    expect(role).toMatch(/id="role"[^>]*>Nimbora</);
    expect(role).not.toContain(octopus);
  });

  it("writes the address or the label alone in a card no wider than its words", () => {
    expect(compose().html).not.toContain('id="qr-code"');
    expect(compose({ ...needed, infoLabel: "Stand 4" }).html).toMatch(/id="cta"[^>]*>Stand 4</);
    const width = (cta: string) =>
      activityLayout(CAMPAIGN_FORMATS.square, { ...needed, cta }, true).pill.width;
    expect(width("a.gal")).toBeLessThan(width("www.hackudc.com"));
  });

  it.each([
    ["screen", true],
    ["x-landscape", true],
    ["square", true],
    ["instagram-post", false],
    ["story", false],
    ["screen-vertical", false],
  ] as const)("has the laptop in %s: %s", (id, shown) => {
    expect(compose(fields, CAMPAIGN_FORMATS[id]).html.includes('id="laptop"')).toBe(shown);
  });

  it("escapes every field and marks the language", () => {
    const { html } = compose();
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("Contenedores &lt;desde&gt; cero");
    expect(html).toContain("Laboratorio 1.2 &amp; patio");
    expect(html).not.toContain("<script");
  });

  it("asks only for the font weights the library loads", () => {
    expect(unloadedWeights(compose().html)).toEqual([]);
  });

  it("records the photo as the request's", () => {
    expect(compose().brand.sources()).toContain("input:photo");
  });

  it("keeps the day, time and place on screen in the whole loop", () => {
    const { html } = compose();
    expect(html).not.toMatch(/#(?:stub|day|time|where|place)[^{}]*\{[^}]*animation/);
    const starts = /out-x \{ from \{ (transform: [^;]+;)/.exec(html)?.[1];
    expect(html).toContain(`@keyframes in-x { to { ${starts}`);
    for (const end of endsOfMotion(html)) expect(end).toBeLessThanOrEqual(7.9);
  });

  it("keeps the drawings inside the piece", () => {
    for (const { format, input, photo } of CASES) {
      const { canvas, laptop, gull } = activityLayout(format, input, photo);
      for (const drawing of [laptop, gull]) {
        if (drawing) expect(inside(drawing, { left: 0, top: 0, ...canvas })).toBe(true);
      }
    }
  });
});
