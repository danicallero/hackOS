import { CAMPAIGN_FORMAT_IDS, CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import { gesturesEnd } from "../src/blocks/flat-emilia.js";
import { textWidth } from "../src/blocks/text-fit.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import {
  type StatisticsLayout,
  statisticsLayout,
  statisticsTemplate,
} from "../src/templates/statistics.js";
import { inside } from "./layout-checks.js";
import { casesOf, composeWith, widest } from "./pieces.js";
import {
  expectApart,
  expectEscaped,
  expectFits,
  fontSize,
  unloadedWeights,
} from "./scene-checks.js";

const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8];
const values = (value: (slot: number) => number) =>
  Object.fromEntries(SLOTS.map((slot) => [`bar${slot}Value`, String(value(slot))]));
const least = {
  headline: "Pizzas <enteiras>",
  bar1: "2026 & máis",
  bar1Value: "12500",
  bar2: "2025",
  bar2Value: "5000",
};
const longest = {
  headline: "De onde veñen as persoas participantes??",
  lead: "Persoas inscritas no HackUDC 2027 segundo a universidade que puxeron no formulario de inscrición!!!!",
  edition: "Quinta edición",
  unit: "km/h",
  ...Object.fromEntries(SLOTS.map((slot) => [`bar${slot}`, "Universidade de Santiago (S)"])),
  ...values((slot) => Math.round(90000 / slot ** 3)),
};
const CASES = casesOf({
  "two bars": least,
  "longest texts": longest,
  "widest letters": { ...widest(statisticsTemplate), ...values(() => 99999) },
  "a bar without a value": { ...least, bar3: "2024" },
  "a value without a name": { ...least, bar5Value: "3", lead: "Fonte: hackOS" },
});

const blocks = ({ masthead, headline, lead, emilia, chart }: StatisticsLayout) => ({
  headline,
  chart,
  ...(lead && { lead }),
  logo: masthead.logo,
  emilia,
});

// #1420: quantities compared with bars.
describe("statistics template", () => {
  it.each(CASES)("keeps the blocks of $name apart and in the safe zone with $text", ({
    format,
    input,
  }) => {
    const layout = statisticsLayout(format, input, "gl");
    const { emilia, ...words } = blocks(layout);
    expectApart(words, layout.safe);
    for (const [name, box] of Object.entries(words)) {
      const hits =
        emilia.left < box.left + box.width &&
        box.left < emilia.left + emilia.width &&
        emilia.top + 6 < box.top + box.height &&
        box.top < emilia.top + emilia.height * 0.915 - 1;
      expect(hits, name).toBe(false);
    }
  });

  it.each(CASES)("keeps every bar of $name with its words in the chart with $text", ({
    format,
    input,
  }) => {
    const { bars, chart } = statisticsLayout(format, input, "gl");
    for (const { label, bar, value } of bars) {
      const valueBox = { left: value.left, top: bar.top, width: value.width, height: bar.height };
      expectFits("interSemibold", label.fitted, 2);
      expect(textWidth("arvoBold", value.text) * value.size).toBeLessThanOrEqual(value.width);
      const drawn = {
        ...(label.fitted.text && { label }),
        ...(bar.width > 0 && { bar }),
        ...(value.text && { value: valueBox }),
      };
      expectApart(drawn, chart);
    }
    for (const [index, { label, bar }] of bars.slice(1).entries()) {
      const before = bars[index];
      const end = Math.max(
        (before?.bar.top ?? 0) + (before?.bar.height ?? 0),
        (before?.label.top ?? 0) + (before?.label.height ?? 0),
      );
      expect(Math.min(bar.top, label.top)).toBeGreaterThanOrEqual(end - 0.5);
    }
  });

  it.each(CAMPAIGN_FORMAT_IDS)("draws the bars of %s in proportion and marks the largest", (id) => {
    const { bars } = statisticsLayout(CAMPAIGN_FORMATS[id], least, "gl");
    const [first, second] = bars;
    expect((second?.bar.width ?? 0) / (first?.bar.width ?? 1)).toBeCloseTo(5000 / 12500, 3);
    expect(bars.map(({ isLargest }) => isLargest)).toEqual([true, false]);
  });

  it("writes the values as the language does, with their unit", () => {
    const text = (locale: "es" | "gl" | "en", unit = "") =>
      statisticsLayout(CAMPAIGN_FORMATS.square, { ...least, unit }, locale).bars[0]?.value.text;
    expect(text("es")).toBe("12.500");
    expect(text("gl")).toBe("12.500");
    expect(text("en")).toBe("12,500");
    expect(text("gl", "%")).toBe("12.500\u00a0%");
  });

  it.each(CAMPAIGN_FORMAT_IDS)("sets no text of %s under 20 px, not even the longest", (id) => {
    const { scale, bars } = statisticsLayout(CAMPAIGN_FORMATS[id], longest, "gl");
    const { html } = composeWith(statisticsTemplate, longest, CAMPAIGN_FORMATS[id]);
    for (const text of ["headline", "lead", "bar1", "bar8"]) {
      expect(fontSize(html, text) * scale, text).toBeGreaterThanOrEqual(20);
    }
    for (const { value } of bars) expect(value.size * scale).toBeGreaterThanOrEqual(20);
  });

  it("escapes every field, loads its font weights and ends the gesture in time", () => {
    const { html } = composeWith(statisticsTemplate, least);
    expectEscaped(html, ["Pizzas &lt;enteiras&gt;", "2026 &amp; máis"]);
    expect(unloadedWeights(html)).toEqual([]);
    const end = gesturesEnd(HACKUDC_2027, [{ id: "emilia", name: "chart", start: 1 }]);
    expect(end).toBeLessThanOrEqual(statisticsTemplate.stillAtSeconds);
  });

  it("keeps Emilia inside the piece", () => {
    for (const { format, input } of CASES) {
      const { canvas, emilia } = statisticsLayout(format, input, "gl");
      expect(inside(emilia, { left: 0, top: 0, ...canvas })).toBe(true);
    }
  });
});
