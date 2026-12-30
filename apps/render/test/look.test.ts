import { CAMPAIGN_FORMATS, type CampaignFormat } from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { Box } from "../src/blocks/poster.js";
import {
  bottomOf,
  type Drawing,
  rightOf,
  type Shape,
  shapeOf,
  type Words,
  wordsArea,
} from "../src/blocks/sheet.js";
import { inside, overlap } from "./layout-checks.js";
import { FORMATS } from "./pieces.js";
import { casesOf, SHEETS, type SheetCase, sheetOf } from "./sheets.js";

/** Under this, nobody reads it on a phone. */
const SMALLEST = 20;

/** The least the logo takes of the width: smaller, it is lost among the drawings. */
const LOGO_SHARE: Record<Shape, number> = { wide: 0.26, square: 0.42, post: 0.45, tall: 0.55 };

const whole = ({ width, height }: CampaignFormat): Box => ({ left: 0, top: 0, width, height });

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
    const solid = drawn.filter(({ id: name, role }) => role !== "setting" && !GROUNDS.test(name));
    for (const drawing of solid) {
      for (const box of solidOf(drawing)) {
        expect(overlap(box, frame.logo), `${drawing.id} over the logo`).toBe(false);
        for (const block of said.filter(({ id: name }) => !drawing.touches?.includes(name))) {
          expect(overlap(box, block.box), `${drawing.id} over ${block.id}`).toBe(false);
        }
      }
    }
    const art = drawn.filter(({ role }) => role === "art");
    for (const drawing of art.filter(({ leaves }) => !leaves)) {
      for (const box of solidOf(drawing)) {
        expect(inside(box, whole(format)), `${drawing.id} is cut by the edge`).toBe(true);
      }
    }
    const families = new Set(art.flatMap(({ family }) => family ?? []));
    expect(families.size, [...families].join(" and ")).toBeLessThanOrEqual(1);
    expect(drawn.filter(({ id: name }) => name === "house").length).toBeLessThanOrEqual(1);
  });

  it.each(FORMATS)("draws the logo large, with room around it, in %s", (_name, format) => {
    const { width, height } = format;
    for (const id of Object.keys(SHEETS)) {
      const { logo } = sheetOf(id, casesOf(id).sample as SheetCase, format).frame;
      expect(logo.width / width, id).toBeGreaterThanOrEqual(LOGO_SHARE[shapeOf(format)]);
      const room = [logo.left, logo.top, width - rightOf(logo), height - bottomOf(logo)];
      expect(Math.min(...room), id).toBeGreaterThanOrEqual(logo.height / 2);
    }
  });

  it("lights fireworks and drops confetti only at New Year", () => {
    const festive = Object.keys(SHEETS).flatMap((id) =>
      Object.entries(casesOf(id))
        .filter(([, piece]) =>
          sheetOf(id, piece).blocks.some((block) => block.id === "celebration"),
        )
        .map(([, piece]) => piece.fields.drawing ?? "newYear"),
    );
    expect(new Set(festive)).toEqual(new Set(["newYear"]));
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
