import { CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import { linesHeight } from "../src/blocks/stage.js";
import { textWidth } from "../src/blocks/text-fit.js";
import {
  FACT_ASIDE,
  NOTICE_LEVELS,
  noticeLayout,
  noticeTemplate,
} from "../src/templates/notice.js";
import {
  casesOf,
  composeWith,
  expectApart,
  expectLoadedWeights,
  inside,
  widest,
} from "./pieces.js";

const fields = {
  level: "change",
  headline: "O obradoiro <Rust> cambia de aula",
  label: "Cambio de aula",
  detail: "A hora é a mesma & quedan prazas.",
  place: "Aula 2.1",
  time: "17:30",
  infoLabel: "Horario:",
  cta: "live.hackudc.com",
};
const longest = {
  level: "urgent",
  headline: "A cerimonia de clausura cambia de sala e de hora",
  label: "Aviso da organización: 2",
  detail:
    "Recollede o equipo antes das doce e agardade no vestíbulo ata que vos avisemos. Reabrimos ás 13:30h.",
  place: "Salón de actos, Facultade de Inf",
  time: "Domingo ás 13:30 (GMT+1)",
  infoLabel: "Consulta o novo horario:",
  cta: "live.hackudc.com/horario",
  qr: `https://hackudc.com/${"a".repeat(100)}`,
};
const only = { level: "info", headline: "Dinner is served" };
const CASES = casesOf({
  "usual texts": fields,
  "longest texts": longest,
  "widest letters": { ...widest(noticeTemplate), level: "urgent" },
  "only the headline": only,
  "no link": { ...only, detail: fields.detail, time: "21:00" },
  "only the link": { ...only, cta: fields.cta },
  "only the QR code": { ...only, level: "urgent", qr: "https://hackudc.com" },
  "only the label of the address": { ...only, infoLabel: "Info point", place: "Hall" },
});

// #1420, H50: an operational notice on a screen or a story.
describe("notice template", () => {
  it("uses its texts at their maximum length", () => {
    for (const [name, max] of Object.entries(noticeTemplate.fieldMaxLength ?? {})) {
      expect((longest as Record<string, string>)[name]?.length, name).toBe(max);
    }
  });

  it.each(CASES)("keeps the blocks of $name apart and in the safe zone with $text", ({
    format,
    input,
  }) => {
    const layout = noticeLayout(format, input);
    const { panel, qr, pill, facts, character, sign, label, headline, detail } = layout;
    const cards = Object.fromEntries(facts.map((fact) => [fact.name, fact]));
    const below = { qr, pill, ...cards };
    for (const box of [layout.lockup, panel, character, ...Object.values(below)]) {
      if (box.width > 0) expect(inside(box, layout.safe)).toBe(true);
    }
    for (const box of [sign, label, headline, detail]) {
      if (box.height > 0) expect(inside(box, panel)).toBe(true);
    }
    expectApart({ panel, ...below });
    expectApart({ lockup: layout.lockup, sign, label, headline, detail });
    expectApart({ character, panel, ...below });
  });

  it.each(CASES)("fits every text of $name in its block with $text", ({ format, input }) => {
    const { headline, detail, label, facts } = noticeLayout(format, input);
    const texts: Record<string, string> = input;
    const boxes = [
      { text: texts.headline?.toUpperCase(), box: headline, font: "arvoBold", lineHeight: 1.06 },
      { text: texts.detail, box: detail, font: "interSemibold", lineHeight: 1.28 },
      ...facts.map((fact) => ({
        text: texts[fact.name],
        box: { ...fact, width: fact.width - FACT_ASIDE },
        font: "arvoBold" as const,
        lineHeight: 1.12,
      })),
    ] as const;
    for (const { text, box, font, lineHeight } of boxes) {
      if (!text) continue;
      const height = linesHeight(text, box.size, box.width, { font, max: 0, lineHeight });
      expect(height).toBeLessThanOrEqual(box.height + 0.5);
      for (const word of text.split(" ")) {
        expect(textWidth(font, word) * box.size).toBeLessThanOrEqual(box.width);
      }
    }
    const width = textWidth("interBold", texts.label?.toUpperCase() ?? "", 0.04) * label.size;
    expect(width).toBeLessThanOrEqual(label.width);
  });

  it.each(
    CASES.filter(({ name, text }) => name !== "1200 × 627" && text === "longest texts"),
  )("sets no text of $name under 20 px, not even the longest", ({ format, input }) => {
    const { scale, headline, detail, label, facts } = noticeLayout(format, input);
    for (const { size } of [detail, label, ...facts]) {
      expect(size * scale).toBeGreaterThanOrEqual(20);
    }
    expect(headline.size * scale).toBeGreaterThanOrEqual(Math.min(50, format.height * 0.07));
  });

  it("makes each fact's card as wide as its words", () => {
    for (const { format } of CASES) {
      const { facts } = noticeLayout(format, { ...only, place: "Hall", time: "21:00" });
      const widest = Math.max(
        ...facts.map(
          ({ name, size }) => textWidth("arvoBold", { place: "Hall", time: "21:00" }[name]) * size,
        ),
      );
      for (const { width } of facts) {
        expect(width).toBeLessThanOrEqual(widest + FACT_ASIDE + 5);
      }
    }
  });

  it("ends the tail just over the head of whoever speaks, on a streetlight that reaches the floor", () => {
    for (const { format } of CASES) {
      for (const level of NOTICE_LEVELS) {
        const input = { ...fields, level };
        const { character: who, streetlight, canvas } = noticeLayout(format, input);
        const { html } = composeWith(noticeTemplate, input, format);
        const [, top = 0, height = 0] = (
          /id="tail"[^>]*top:([\d.]+)px;[^"]*height:([\d.]+)px/.exec(html) ?? []
        ).map(Number);
        const tip = top + (height * 41) / 44;
        expect(who.top - tip).toBeGreaterThan(20);
        expect(who.top - tip).toBeLessThan(32);
        expect(streetlight.top + streetlight.height).toBeGreaterThan(canvas.height);
      }
    }
  });

  it("tells the levels apart by their sign and character, not only by color", () => {
    const pieces = NOTICE_LEVELS.map((level) => composeWith(noticeTemplate, { ...fields, level }));
    const signs = pieces.map(
      ({ html }) => /id="sign"[^>]*><svg[^>]*>(.*?)<\/svg>/s.exec(html)?.[1],
    );
    const shapes = signs.map((sign) => sign?.replace(/#[0-9a-f]{6}/g, ""));
    expect(new Set(shapes).size).toBe(3);
    const cast = pieces.map(({ brand }) =>
      brand.sources().find((path) => path.includes("characters")),
    );
    expect(new Set(cast).size).toBe(3);
    expect(noticeTemplate.fieldValues?.level).toEqual(["info", "change", "urgent"]);
  });

  it("never flashes: no opacity changes, and no cycle shorter than a second", () => {
    const { html } = composeWith(noticeTemplate, { ...fields, level: "urgent" });
    const motion = html.slice(html.indexOf("/* Every cycle"), html.indexOf("</style>"));
    expect(motion).not.toMatch(/opacity|visibility|color/);
    const cycles = [...motion.matchAll(/animation: \w+ ([\d.]+)s ease-in-out infinite/g)].map(
      (match) => Number(match[1]),
    );
    expect(cycles).toHaveLength(5);
    for (const seconds of cycles) {
      expect(seconds).toBeGreaterThanOrEqual(1);
      // Whole cycles, so the last frame is the first and a screen can loop it.
      expect(noticeTemplate.durationSeconds % seconds).toBe(0);
    }
  });

  it("escapes every field, marks the language and shows only what it is given", () => {
    const { html } = composeWith(noticeTemplate, fields);
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("O obradoiro &lt;Rust&gt; cambia de aula");
    expect(html).toContain("A hora é a mesma &amp; quedan prazas.");
    const bare = composeWith(noticeTemplate, only, CAMPAIGN_FORMATS.story).html;
    for (const id of ["label", "detail", "place", "time", "pill", "qr-code"]) {
      expect(html).toContain(`id="${id}"`);
      expect(bare).not.toContain(`id="${id}"`);
    }
  });

  it("asks only for the font weights the library loads", () => {
    expectLoadedWeights(composeWith(noticeTemplate, fields).html);
  });
});
