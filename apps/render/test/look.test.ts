import { CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { Box } from "../src/blocks/poster.js";
import { type Drawing, shapeOf, type Words, wordsArea } from "../src/blocks/sheet.js";
import { inside, overlap } from "./layout-checks.js";
import { FORMATS } from "./pieces.js";
import { casesOf, SHEETS, sheetOf } from "./sheets.js";

/** Under this, nobody reads it on a phone. */
const SMALLEST = 20;

/** What words cannot go under: the solid parts of a drawing, in pixels of the piece. */
const solidOf = ({ box, solid = [{ left: 0, top: 0, width: 1, height: 1 }] }: Drawing): Box[] =>
  solid.map(({ left, top, width, height }) => ({
    left: box.left + left * box.width,
    top: box.top + top * box.height,
    width: width * box.width,
    height: height * box.height,
  }));

// Lines and bars carry words on them, and a folder carries the logo.
const GROUNDS = /^(folder|bar\d|line\d|floor)$/;

const cases = Object.keys(SHEETS).flatMap((id) =>
  FORMATS.flatMap(([name, format]) =>
    Object.entries(casesOf(id)).map(([text, piece]) => ({ id, name, format, text, piece })),
  ),
);

// #1420: what makes the pieces read at a glance, for every template of one flat color.
describe("the look of the pieces", () => {
  it.each(cases)("$id in $name with $text", ({ id, format, text, piece }) => {
    const { blocks, frame } = sheetOf(id, piece, format);
    const area = wordsArea(format);
    const said = blocks.filter((block): block is Words => block.kind === "words");
    const drawn = blocks.filter((block): block is Drawing => block.kind === "drawing");

    for (const { id: name, box, size } of said) {
      expect(inside(box, area), `${name} leaves the safe zone`).toBe(true);
      if (text !== "the widest words") {
        expect(size, `${name} is too small`).toBeGreaterThanOrEqual(SMALLEST);
      }
    }
    for (const [index, { id: name, box }] of said.entries()) {
      expect(overlap(box, frame.logo), `${name} over the logo`).toBe(false);
      for (const other of said.slice(index + 1)) {
        expect(overlap(box, other.box), `${name} over ${other.id}`).toBe(false);
      }
    }
    const solid = drawn.filter(({ id: name }) => !GROUNDS.test(name));
    for (const drawing of solid) {
      for (const box of solidOf(drawing)) {
        expect(overlap(box, frame.logo), `${drawing.id} over the logo`).toBe(false);
        for (const block of said.filter(({ id: name }) => !drawing.touches?.includes(name))) {
          expect(overlap(box, block.box), `${drawing.id} over ${block.id}`).toBe(false);
        }
      }
    }
    // The dishes of a meal are one pile.
    const drawings = new Set(
      drawn.filter(({ role }) => role === "art").map(({ id: name }) => name.replace(/-\d$/, "")),
    );
    expect(drawings.size, [...drawings].join(" and ")).toBeLessThanOrEqual(1);
  });

  it("keeps the words of a square inside the 3:4 that Instagram shows in the grid", () => {
    const { left, width } = wordsArea(CAMPAIGN_FORMATS.square);
    const shown = 1080 * (3 / 4);
    expect(left).toBeGreaterThan((1080 - shown) / 2);
    expect(left + width).toBeLessThan((1080 + shown) / 2);
  });

  it("gives each format a layout by its proportions", () => {
    const shapes = Object.values(CAMPAIGN_FORMATS).map(shapeOf);
    expect(new Set(shapes)).toEqual(new Set(["wide", "square", "post", "tall"]));
  });
});
