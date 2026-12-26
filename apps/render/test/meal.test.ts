import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormat,
} from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { Box } from "../src/blocks/poster.js";
import { textWidth } from "../src/blocks/text-fit.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { BrandStage } from "../src/brand/library.js";
import { type MealLayout, mealLayout, mealTemplate } from "../src/templates/meal.js";
import {
  expectApart,
  expectFits,
  FORMATS,
  fontSize,
  unloadedWeights,
  widest,
} from "./scene-checks.js";

const DRAWINGS = ["burger", "tortilla", "churros"] as const;
const drawn = { dish1Drawing: "burger", dish2Drawing: "tortilla", dish3Drawing: "churros" };
const fields = {
  headline: "¡A comer!",
  day: "Sábado 27",
  time: "14:00",
  place: "Cafetería & patio",
  dish1: "Hamburguesa <doble>",
  dish2: "Tortilla",
  dish3: "Churros con chocolate",
  ...drawn,
  edition: "5ª edición",
};
const needed = { headline: "Lunch", day: "Friday 26", time: "14:00", dish1: "Lasagna" };
const longest = {
  headline: "Xa podes pasar a xantar connosco",
  day: "Mércores 26 de feb",
  time: "19:00 - 20:30",
  place: "Salón de actos da Facultade, UDC",
  dish1: "Hamburguesa con queixo de tetill",
  dish2: "Tortilla de patacas con cebola!!",
  dish3: "Churros recheos con chocolate xx",
  ...drawn,
  edition: "Quinta edición",
};
const INPUTS: [string, Record<string, string>][] = [
  ["usual texts", fields],
  ["longest texts", longest],
  ["widest letters", { ...widest(mealTemplate), ...drawn }],
  ["one dish without a drawing", needed],
  ["one dish", { ...needed, dish1Drawing: "churros" }],
  ["two dishes, the second one missing", { ...needed, dish3: "Churros", dish3Drawing: "churros" }],
];
const CASES = FORMATS.flatMap(([name, format]) =>
  INPUTS.map(([text, input]) => ({ name, format, text, input })),
);

function compose(
  input: Record<string, string> = fields,
  format: CampaignFormat = CAMPAIGN_FORMATS.screen,
) {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", brandDir: "/brand" });
  return mealTemplate.compose({
    formatId: "screen",
    format,
    locale: "gl",
    fields: input,
    images: {},
    brand,
  });
}

function blocks(layout: MealLayout, input: Record<string, string>): Record<string, Box> {
  const columns = layout.arrangement === "columns";
  return {
    lockup: layout.lockup,
    title: layout.title,
    when: layout.when.box,
    ...(input.edition && { tag: layout.tag }),
    ...Object.fromEntries(layout.dishes.map(({ slot, name }) => [`name${slot}`, name])),
    ...Object.fromEntries(
      layout.dishes.flatMap(({ slot, drawing }) => {
        if (!drawing) return [];
        // It stands a little into the table or shelf under it, where no words are.
        const height = drawing.box.height - (columns ? 10 : 3);
        return [[`drawing${slot}`, { ...drawing.box, height }]];
      }),
    ),
  };
}

// #1420: what there is to eat.
describe("meal template", () => {
  it.each([
    ["screen", "columns"],
    ["x-landscape", "columns"],
    ["square", "columns"],
    ["instagram-post", "rows"],
    ["story", "rows"],
    ["screen-vertical", "rows"],
  ] as const)("puts the dishes of %s in %s", (id, arrangement) => {
    expect(mealLayout(CAMPAIGN_FORMATS[id], fields).arrangement).toBe(arrangement);
    expect(mealLayout(CAMPAIGN_FORMATS[id], needed).arrangement).toBe("columns");
  });

  it("is tested with texts its limits accept", () => {
    for (const [name, max] of Object.entries(mealTemplate.fieldMaxLength ?? {})) {
      const length = (longest as Record<string, string>)[name]?.length ?? 0;
      expect(length, name).toBeLessThanOrEqual(max);
      expect(length, name).toBeGreaterThan(0.85 * max);
    }
  });

  it.each(CASES)("keeps the blocks of $name apart and in the safe zone with $text", ({
    format,
    input,
  }) => {
    const layout = mealLayout(format, input);
    expectApart(blocks(layout, input), layout.safe);
  });

  it.each(CASES)("fits every text of $name in its block with $text", ({ format, input }) => {
    const { when, dishes, table } = mealLayout(format, input);
    expectFits("arvoBold", when.time, 1);
    expectFits("interBold", when.day, 1);
    expectFits("arvoBold", when.place, 2);
    const beside = Math.max(when.day.width, when.place.width + when.place.size * 1.3);
    expect(when.time.width + beside + 36 + 88).toBeLessThanOrEqual(when.box.width + 0.5);
    expect(when.day.height + when.place.height + 6).toBeLessThanOrEqual(when.box.height);
    expect(textWidth("arvoBold", when.time.text) * when.time.size).toBeLessThanOrEqual(
      when.time.width,
    );
    for (const { name } of dishes) {
      expectFits("arvoBold", name);
      if (table) expect(name.height).toBeLessThanOrEqual(table.height - 20);
    }
  });

  it.each(CAMPAIGN_FORMAT_IDS)("sets no text of %s under 20 px, not even the longest", (id) => {
    const { scale } = mealLayout(CAMPAIGN_FORMATS[id], longest);
    const html = compose(longest, CAMPAIGN_FORMATS[id]);
    for (const text of ["edition", "title", "time", "day", "place", "dish1", "dish2", "dish3"]) {
      expect(fontSize(html, text) * scale, text).toBeGreaterThanOrEqual(20);
    }
  });

  it.each(CASES)("writes the dishes of $name at one size with $text", ({ format, input }) => {
    const { dishes } = mealLayout(format, input);
    expect(new Set(dishes.map(({ name }) => name.size)).size).toBe(1);
  });

  it("shows only the dishes and drawings it is given", () => {
    const html = compose({ ...needed, dish3: "Churros", dish3Drawing: "churros" });
    expect(html).toMatch(/id="dish1"[^>]*>Lasagna</);
    expect(html).not.toContain('id="drawing1"');
    expect(html).not.toContain('id="dish2"');
    expect(html).toContain('id="drawing3"');
    expect(html).not.toContain('id="where"');
  });

  it("keeps the proportions of every drawing", () => {
    for (const drawing of DRAWINGS) {
      const asset = HACKUDC_2027.illustrations[drawing];
      const { dishes } = mealLayout(CAMPAIGN_FORMATS.screen, { ...needed, dish1Drawing: drawing });
      const box = dishes[0]?.drawing?.box;
      expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(
        (asset?.width ?? 0) / (asset?.height ?? 1),
        3,
      );
    }
  });

  it("escapes every field and marks the language", () => {
    const html = compose();
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("Hamburguesa &lt;doble&gt;");
    expect(html).toContain("Cafetería &amp; patio");
    expect(html).not.toContain("<script");
  });

  it("asks only for the font weights the library loads", () => {
    expect(unloadedWeights(compose())).toEqual([]);
  });

  it("keeps when and where on screen in the whole loop", () => {
    const html = compose();
    expect(html).not.toMatch(/#(?:when|day|time|where|place)[^{}]*\{[^}]*animation/);
    const leaving = [...html.matchAll(/animation-delay:\d+ms, (\d+)ms/g)].map(([, at]) =>
      Number(at),
    );
    // The three dishes and their names.
    expect(leaving).toHaveLength(6);
    for (const start of leaving) expect(start + 400).toBeLessThanOrEqual(7900);
  });
});
