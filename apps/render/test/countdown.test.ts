import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormat,
} from "@hackos/shared/campaign-render";
import { describe, expect, it, vi } from "vitest";
import type { Box } from "../src/blocks/poster.js";
import { textWidth } from "../src/blocks/text-fit.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { BrandStage } from "../src/brand/library.js";
import {
  type CountdownLayout,
  countdownLayout,
  countdownTemplate,
  pagesOf,
} from "../src/templates/countdown.js";
import { overlap } from "./layout-checks.js";
import {
  endsOfMotion,
  expectApart,
  expectFits,
  FORMATS,
  fontSize,
  unloadedWeights,
  widest,
} from "./scene-checks.js";

const fields = {
  before: "Faltan",
  number: "3",
  after: "días",
  date: "26 - 28 <febrero> 2027",
  place: "Facultad de Informática & patio",
  edition: "5ª edición",
  infoLabel: "Más info en:",
  cta: "www.hackudc.com",
};
const needed = { number: "10", after: "days to go" };
const longest = {
  before: "Xa só che quedan",
  number: "999",
  after: "minutos e medio!",
  date: "mércores, 26 de febreiro '27",
  place: "Facultade de Informática da Coruña!!",
  edition: "Quinta edición",
  infoLabel: "Coñece máis cousas aquí:",
  cta: "hackudc.gpul.org/horario",
};
const INPUTS: [string, Record<string, string>][] = [
  ["usual texts", fields],
  ["longest texts", longest],
  ["widest letters", { ...widest(countdownTemplate), number: "998" }],
  ["only what it needs", needed],
  ["only a place", { ...needed, place: "A Coruña" }],
  ["only the label", { ...needed, infoLabel: "Stand 4" }],
  ["only a date", { ...needed, date: "26 - 28 febrero 2027" }],
];
const CASES = FORMATS.flatMap(([name, format]) =>
  INPUTS.map(([text, input]) => ({ name, format, text, input })),
);

function compose(
  input: Record<string, string> = fields,
  format: CampaignFormat = CAMPAIGN_FORMATS.screen,
) {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", brandDir: "/brand" });
  return countdownTemplate.compose({
    formatId: "screen",
    format,
    locale: "gl",
    fields: input,
    images: {},
    brand,
  });
}

function blocks(layout: CountdownLayout, input: Record<string, string>): Record<string, Box> {
  return {
    lockup: layout.lockup,
    calendar: layout.pad.box,
    leftGull: layout.gulls[0],
    rightGull: layout.gulls[1],
    ...(input.edition && { tag: layout.tag }),
    ...((input.date ?? input.place) && { when: layout.when.box }),
    ...((input.cta ?? input.infoLabel) && { pill: layout.pill }),
  };
}

// #1420: how much is left until something.
describe("countdown template", () => {
  it("is tested with texts its limits accept", () => {
    for (const [name, max] of Object.entries(countdownTemplate.fieldMaxLength ?? {})) {
      const length = (longest as Record<string, string>)[name]?.length ?? 0;
      expect(length, name).toBeLessThanOrEqual(max);
      expect(length, name).toBeGreaterThan(0.85 * max);
    }
  });

  it.each(CASES)("keeps the blocks of $name apart and in the safe zone with $text", ({
    format,
    input,
  }) => {
    const layout = countdownLayout(format, input);
    const drawn = blocks(layout, input);
    expectApart(drawn, layout.safe);
    for (const [name, box] of Object.entries(drawn)) {
      expect(overlap(layout.lighthouse, box), name).toBe(false);
    }
  });

  it.each(CASES)("fits every text of $name in its block with $text", ({ format, input }) => {
    const { pad, when } = countdownLayout(format, input);
    expectFits("arvoBold", pad.before, 1);
    expectFits("arvoBold", pad.after, 1);
    expectFits("arvoBold", when.date, 2);
    expectFits("interRegular", when.place, 1);
    expect(pad.before.height).toBeLessThanOrEqual(pad.strip);
    expect(pad.number.top + pad.number.height + pad.after.height).toBeLessThan(pad.box.height);
    expect(when.date.height + when.place.height).toBeLessThanOrEqual(when.box.height);
    for (const page of pagesOf(input.number ?? "")) {
      expect(textWidth("arvoBold", page) * pad.number.size).toBeLessThanOrEqual(pad.box.width - 96);
    }
    // Arvo's digits are 0.74 of the size tall.
    expect(pad.number.size * 0.74).toBeLessThanOrEqual(pad.number.height);
  });

  it.each(CAMPAIGN_FORMAT_IDS)("sets no text of %s under 20 px, not even the longest", (id) => {
    const { scale } = countdownLayout(CAMPAIGN_FORMATS[id], longest);
    const html = compose(longest, CAMPAIGN_FORMATS[id]);
    for (const text of ["edition", "before", "after", "date", "place", "info-label", "cta"]) {
      expect(fontSize(html, text) * scale, text).toBeGreaterThanOrEqual(20);
    }
  });

  it.each(
    CAMPAIGN_FORMAT_IDS,
  )("makes the number several times larger than the rest of %s", (id) => {
    const { pad, when } = countdownLayout(CAMPAIGN_FORMATS[id], fields);
    for (const { size } of [pad.before, pad.after, when.date]) {
      expect(pad.number.size).toBeGreaterThan(3 * size);
    }
  });

  it("counts down to the number of the request", () => {
    expect(pagesOf("3")).toEqual(["5", "4", "3"]);
    expect(pagesOf("999")).toEqual(["1001", "1000", "999"]);
    const pages = [...compose().matchAll(/class="number"[^>]*>(\d+)</g)].map((match) => match[1]);
    // The page that stays is under the ones that are torn off.
    expect(pages).toEqual(["3", "4", "5"]);
  });

  it("gives the same piece for the same request, whatever the day", () => {
    vi.useFakeTimers();
    try {
      const pieces = ["2027-02-23", "2027-02-25"].map((day) => {
        vi.setSystemTime(new Date(day));
        return compose();
      });
      expect(pieces[0]).toBe(pieces[1]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the date, the place and the links whenever they are given", () => {
    expect(compose({ ...needed, place: "A Coruña" })).toMatch(/id="place"[^>]*>A Coruña</);
    expect(compose({ ...needed, date: "Mañana" })).toMatch(/id="date"[^>]*>Mañana</);
    expect(compose(needed)).not.toContain('id="when"');
    expect(compose(needed)).not.toContain('id="pill"');
    expect(compose({ ...needed, infoLabel: "Stand 4" })).toMatch(/id="cta"[^>]*>Stand 4</);
  });

  it("escapes every field and marks the language", () => {
    const html = compose();
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("26 - 28 &lt;febrero&gt; 2027");
    expect(html).toContain("Facultad de Informática &amp; patio");
    expect(html).not.toContain("<script");
  });

  it("asks only for the font weights the library loads", () => {
    expect(unloadedWeights(compose())).toEqual([]);
  });

  it("keeps the logo and the words over the calendar as it comes and goes", () => {
    const html = compose();
    for (const id of ["lockup", "edition", "when", "pill"]) {
      expect(html.indexOf(`id="${id}"`), id).toBeGreaterThan(html.indexOf('id="carried"'));
    }
  });

  it("brings the calendar from out of the piece and takes it back there, so it loops", () => {
    for (const { format, input } of CASES) {
      const html = compose(input, format);
      const { pad } = countdownLayout(format, input);
      const away = /@keyframes bring \{ from \{ (transform: translateY\((-\d+)px\);)/.exec(html);
      expect(Number(away?.[2])).toBeLessThan(-(pad.box.top + pad.box.height + 20));
      expect(html).toContain(`@keyframes take { to { ${away?.[1]}`);
      for (const end of endsOfMotion(html)) expect(end).toBeLessThanOrEqual(9.95);
    }
  });
});
