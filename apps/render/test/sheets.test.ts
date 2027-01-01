import { CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { Box } from "../src/blocks/poster.js";
import { bottomOf, type Drawing, type Sheet, type Words, words } from "../src/blocks/sheet.js";
import { overlap } from "./layout-checks.js";
import { composeWith, FORMATS } from "./pieces.js";
import { casesOf, imagesOf, SHEETS, type SheetCase, sheetOf, templateOf } from "./sheets.js";

type Fields = Record<string, string>;

const wordsOf = ({ blocks }: Sheet, id: string) =>
  blocks.find((block): block is Words => block.kind === "words" && block.id === id);
const drawingOf = ({ blocks }: Sheet, id: string) =>
  blocks.find((block): block is Drawing => block.kind === "drawing" && block.id === id);
const draw = (id: string, fields: Fields, images: readonly string[] = []) =>
  sheetOf(id, { fields, images: imagesOf(images) });
const sample = (id: string): Fields => ({ ...templateOf(id).sampleFields });
/** The words of a piece from the largest to the smallest. */
const bySize = ({ blocks }: Sheet) =>
  blocks
    .filter((block): block is Words => block.kind === "words")
    .sort((a, b) => b.size - a.size)
    .map(({ id }) => id);

describe("every template of one flat color (#1420)", () => {
  it.each(Object.keys(SHEETS))("%s writes its words escaped and in its language", (id) => {
    const template = templateOf(id);
    const names = [...template.requiredFields, ...template.optionalFields];
    const name = names.find((field) => template.fieldMaxLength?.[field]) ?? "";
    const fields = { ...sample(id), [name]: "A <b> & C" };
    const { html } = composeWith(
      template,
      fields,
      CAMPAIGN_FORMATS.square,
      imagesOf(template.requiredImages ?? []),
    );
    expect(html).toContain('<html lang="gl">');
    expect(html).not.toContain("<b>");
    expect(html).toMatch(/&lt;b(&gt;)?/);
  });

  it.each(Object.keys(SHEETS))("%s is still, with everything in place, before its still", (id) => {
    const template = templateOf(id);
    const { html } = composeWith(
      template,
      sample(id),
      CAMPAIGN_FORMATS.square,
      imagesOf(template.requiredImages ?? []),
    );
    const ends = [...html.matchAll(/ (\d+)ms cubic-bezier\([^)]+\) (-?\d+)ms(?: (\d+))?/g)].map(
      ([, lasts, start, turns = "1"]) => Number(lasts) * Number(turns) + Number(start),
    );
    expect(Math.max(0, ...ends)).toBeLessThanOrEqual(template.stillAtSeconds * 1000);
    expect(html).not.toContain("infinite");
  });
});

describe("words", () => {
  const box = { left: 0, top: 0, width: 400, height: 400 };

  it("never leaves a word of one letter alone at the end of a line", () => {
    expect(words("title", "¡A comer!", box, { max: 200 }).text).toBe("¡A\u00a0comer!");
  });

  it("takes the height its letters need: accents and tails too", () => {
    const height = (text: string) => words("title", text, box, { max: 50 }).box.height;
    expect(height("Áa")).toBeGreaterThan(height("Aa"));
    expect(height("Ag")).toBeGreaterThan(height("Aa"));
  });
});

describe("notice", () => {
  const notice = { headline: "Cambio de aula", level: "change" };

  it("makes the answer the largest: the place, then the time, then the notice", () => {
    expect(bySize(draw("notice", { ...notice, place: "Aula 2", time: "17:30" }))[0]).toBe("place");
    expect(bySize(draw("notice", { ...notice, time: "17:30" }))[0]).toBe("time");
    expect(bySize(draw("notice", notice))[0]).toBe("headline");
  });

  it("says how urgent it is with its color", () => {
    const colors = ["info", "change", "urgent"].map((level) => {
      return draw("notice", { ...notice, level }).color;
    });
    expect(colors).toEqual(["sky", "yellow", "red"]);
  });

  it("has Emilia only where the words leave her room", () => {
    const short = { ...notice, place: "Aula 2.1", time: "17:30" };
    expect(drawingOf(draw("notice", short), "emilia")).toBeDefined();
    const long = casesOf("notice")["the longest words"] as SheetCase;
    expect(drawingOf(sheetOf("notice", long, CAMPAIGN_FORMATS.square), "emilia")).toBeUndefined();
  });

  it("has no code in a story, which is read on the phone that would scan it", () => {
    const piece = { fields: { ...notice, qr: "https://hackudc.com" }, images: {} };
    expect(drawingOf(sheetOf("notice", piece), "qr")).toBeDefined();
    expect(drawingOf(sheetOf("notice", piece, CAMPAIGN_FORMATS.story), "qr")).toBeUndefined();
  });
});

describe("places left", () => {
  it.each(FORMATS)("stands her on the last digit in %s", (_name, format) => {
    const sheet = sheetOf("places-left", { fields: sample("places-left"), images: {} }, format);
    const number = wordsOf(sheet, "count")?.box;
    const emilia = drawingOf(sheet, "emilia")?.box;
    if (!number || !emilia) throw new Error("Nothing to stand on");
    const soles = emilia.top + emilia.height;
    expect(soles).toBeGreaterThan(number.top);
    expect(soles).toBeLessThan(number.top + number.height * 0.2);
    expect(emilia.left + emilia.width / 2).toBeGreaterThan(number.left + number.width / 2);
  });

  it("gives her place to the photo", () => {
    const sheet = draw("places-left", sample("places-left"), ["photo"]);
    expect(drawingOf(sheet, "photo")).toBeDefined();
    expect(drawingOf(sheet, "emilia")).toBeUndefined();
  });
});

describe("activity and winners", () => {
  it("draw the photo instead of Emilia", () => {
    expect(drawingOf(draw("activity", sample("activity"), ["photo"]), "emilia")).toBeUndefined();
    expect(drawingOf(draw("winners", sample("winners"), ["project"]), "emilia")).toBeUndefined();
  });

  it.each([
    ["es", "3.º Reto"],
    ["gl", "3.º Reto"],
    ["en", "3rd Reto"],
  ] as const)("write the position in %s", (locale, expected) => {
    const piece = { fields: { prize: "Reto", project: "Marea", position: "3" }, images: {} };
    expect(wordsOf(sheetOf("winners", piece, undefined, locale), "prize")?.text).toBe(expected);
  });
});

describe("meal", () => {
  it("puts the dishes with a drawing on the table, each once", () => {
    const sheet = draw("meal", {
      ...sample("meal"),
      ...{ dish2: "Tortilla", dish2Drawing: "tortilla", dish3: "Outra", dish3Drawing: "burger" },
    });
    const [first, second] = ["dish-0", "dish-1"].map((id) => drawingOf(sheet, id)?.box);
    if (!first || !second) throw new Error("No dishes");
    expect(first.top + first.height).toBeCloseTo(second.top + second.height);
    expect(overlap(first, second)).toBe(false);
    expect(drawingOf(sheet, "dish-2")).toBeUndefined();
  });

  it("draws a dish by its name when nobody has chosen its drawing", () => {
    const sheet = draw("meal", {
      ...sample("meal"),
      dish1: "Tortilla de patacas",
      dish1Drawing: "",
    });
    expect(drawingOf(sheet, "dish-0")?.html).toContain("tortilla");
  });

  it("has everyone waiting at an empty table when no dish has a drawing", () => {
    const sheet = draw("meal", {
      headline: "Cea",
      day: "Venres",
      time: "21:00",
      dish1: "Pizza",
    });
    expect(drawingOf(sheet, "emilia")).toBeDefined();
    expect(drawingOf(sheet, "dish-0")).toBeUndefined();
  });
});

describe("information", () => {
  const points = { headline: "Que traer", item1: "Portátil", item2: "Saco" };

  it("happens where its drawing says, and on the coast at night without one", () => {
    const colorOf = (fields: Fields) => draw("information", { ...points, ...fields }).color;
    const places = ["bus", "crab", "shrimp", "seagull", "lighthouse"];
    expect(places.map((illustration) => colorOf({ illustration }))).toEqual([
      ...["sky", "pale", "pale", "sky", "navy"],
    ]);
    expect(colorOf({})).toBe("navy");
  });

  it("leaves no gap for a point that is missing", () => {
    const sheet = draw("information", { ...points, item5: "Ganas" });
    expect(wordsOf(sheet, "item3")?.text).toBe("Ganas");
    expect(wordsOf(sheet, "item4")).toBeUndefined();
  });

  it("writes every title at the same size", () => {
    const sheet = draw("information", {
      ...{ ...points, item3: "Un cargador para o portátil", item4: "Ganas" },
      ...{ item4Detail: "De aprender algo que non sabías" },
    });
    const sizes = [1, 2, 3, 4].map((index) => wordsOf(sheet, `item${index}`)?.size);
    expect(new Set(sizes).size).toBe(1);
  });
});

describe("schedule", () => {
  const day = { day: "Sábado 27", activity1: "Almorzo", activity1Time: "09:00" };
  const second = { activity2: "Comida", activity2Time: "14:00", activity2Place: "Cafetaría" };

  it("has larger words on a day with little in it", () => {
    const sizeOf = (fields: Fields) => wordsOf(draw("schedule", fields), "activity1")?.size ?? 0;
    expect(sizeOf(day)).toBeGreaterThan(sizeOf(sample("schedule")));
  });

  it("writes the titles, and the times, at one size, and no place over its title", () => {
    const sheet = draw("schedule", { ...day, ...second });
    const sizeOf = (id: string) => wordsOf(sheet, id)?.size ?? 0;
    expect(sizeOf("activity1")).toBe(sizeOf("activity2"));
    expect(sizeOf("time1")).toBe(sizeOf("time2"));
    expect(sizeOf("place2")).toBeLessThan(sizeOf("activity2"));
  });
});

describe("sponsor and sponsors", () => {
  it.each(["root", "<root>", "</root>"])("writes the package %s as a tag", (name) => {
    const sheet = draw("sponsor", { ...sample("sponsor"), package: name }, ["logo"]);
    expect(wordsOf(sheet, "package")?.text).toBe("< root />");
  });

  it("writes the name once, in the headline or on its own", () => {
    const named = (headline: string) =>
      wordsOf(draw("sponsor", { headline, sponsor: "Nimbora" }, ["logo"]), "sponsor")?.text;
    expect(named("Novo patrocinador!")).toBe("Nimbora");
    expect(named("Benvida, NIMBORA!")).toBeUndefined();
  });

  it("puts the light logo of a sponsor on a dark panel", () => {
    const panels = ["light", "dark"].map(
      (logoSurface) =>
        drawingOf(draw("sponsor", { ...sample("sponsor"), logoSurface }, ["logo"]), "panel")?.html,
    );
    expect(panels[0]).not.toBe(panels[1]);
  });

  const housed = (count: number, more: Fields = {}) =>
    draw(
      "sponsors",
      { headline: "Grazas", ...more },
      Array.from({ length: count }, (_, index) => `logo${index + 1}`),
    );
  const boxOf = (sheet: Sheet, name: string) => drawingOf(sheet, name)?.box as Box;
  const surface = ({ width, height }: Box) => width * height;

  it("puts the light logos of the sponsors in dark windows", () => {
    const [light, dark] = ["light", "dark"].map(
      (logoSurface) => drawingOf(housed(2, { logoSurface }), "house-1")?.html,
    );
    expect(light).not.toBe(dark);
  });

  it.each([
    2, 3, 5, 7, 12,
  ])("draws %i logos of one level whole, apart and with the same surface", (count) => {
    const sheet = housed(count, { levels: Array(count).fill("2").join(",") });
    const logos = Object.entries(imagesOf(Array.from({ length: count }, (_, i) => `logo${i + 1}`)));
    const boxes = logos.map(([name]) => boxOf(sheet, name));
    const areas = boxes.map(surface);
    expect(Math.max(...areas) / Math.min(...areas)).toBeCloseTo(1);
    for (const [index, box] of boxes.entries()) {
      const { width = 0, height = 1 } = logos[index]?.[1] ?? {};
      expect(box.width / box.height).toBeCloseTo(width / height);
      for (const other of boxes.slice(index + 1)) expect(overlap(box, other)).toBe(false);
    }
  });

  it("puts the first level over the second and the others (H45)", () => {
    const sheet = housed(6, { levels: "1,2,2,2,3," });
    const [root, admin, , , user, unnamed] = Array.from({ length: 6 }, (_, index) =>
      boxOf(sheet, `logo${index + 1}`),
    ) as Box[];
    expect(bottomOf(root as Box)).toBeLessThan((admin as Box).top);
    expect(bottomOf(admin as Box)).toBeLessThan((user as Box).top);
    const [large = 0, middle = 0, small = 0] = [root, admin, user].map((box) =>
      surface(box as Box),
    );
    expect(large).toBeGreaterThan(middle);
    expect(middle).toBeGreaterThan(small);
    expect(surface(unnamed as Box)).toBeCloseTo(small);
  });

  it("fills the three parts of the house in their order without levels", () => {
    const sheet = housed(9);
    const tops = Array.from({ length: 9 }, (_, index) => boxOf(sheet, `logo${index + 1}`)).map(
      ({ top, height }) => Math.round(top + height / 2),
    );
    const rows = [...new Set(tops)];
    expect(rows.map((row) => tops.filter((top) => top === row).length)).toEqual([1, 3, 5]);
    expect(rows).toEqual(rows.toSorted((a, b) => a - b));
  });

  it.each(FORMATS)("keeps every logo apart on each floor in %s", (_name, format) => {
    for (const levels of ["1,1,2,2,2,3", "1,1,1,2,3,3,3,3,3,3,3,3"]) {
      const names = levels.split(",").map((_, index) => `logo${index + 1}`);
      const piece = { fields: { headline: "Grazas", levels }, images: imagesOf(names) };
      const boxes = names.map((name) => boxOf(sheetOf("sponsors", piece, format), name));
      for (const [index, box] of boxes.entries()) {
        for (const other of boxes.slice(index + 1)) expect(overlap(box, other)).toBe(false);
      }
    }
  });
});

describe("statistics", () => {
  const two = {
    headline: "Pizzas",
    bar1: "2025",
    bar1Value: "5000",
    bar2: "2026",
    bar2Value: "12500",
  };

  it.each(FORMATS)("draws the bars to scale from the edge in %s", (_name, format) => {
    const sheet = sheetOf("statistics", { fields: two, images: {} }, format);
    const [first, second] = ["bar1", "bar2"].map((id) => drawingOf(sheet, id)?.box);
    if (!first || !second) throw new Error("No bars");
    const start = sheet.frame.body.left;
    expect([first.left, second.left]).toEqual([0, 0]);
    expect((first.width - start) / (second.width - start)).toBeCloseTo(0.4);
  });

  it("writes the figures as the language does", () => {
    expect(wordsOf(draw("statistics", { ...two, unit: "%" }), "value2")?.text).toBe(
      "12.500\u00a0%",
    );
  });

  it("leaves out a value without a name and the bar of a name without a value", () => {
    const sheet = draw("statistics", { ...two, bar3: "2024", bar5Value: "3" });
    expect(wordsOf(sheet, "label3")?.text).toBe("2024");
    expect(drawingOf(sheet, "bar3")).toBeUndefined();
    expect(wordsOf(sheet, "label4")).toBeUndefined();
  });
});
