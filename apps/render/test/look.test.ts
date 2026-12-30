import { CAMPAIGN_FORMATS, type CampaignFormat } from "@hackos/shared/campaign-render";
import { EMILIA_STROKES } from "@hackos/shared/mascot-art";
import { describe, expect, it } from "vitest";
import { edgeOf } from "../src/blocks/cast.js";
import type { Box } from "../src/blocks/poster.js";
import {
  bottomOf,
  type Drawing,
  rightOf,
  rowsOf,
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

/** What says A Coruña. A piece has one of them, or none. */
const PLACES = /^(house|tower|lighthouse|streetlight|bay|gull)$/;

const GRAPE = "#a9d36a";
const RIM = 14;

/** The grapes of a drawing in the order they are painted, by their middle in its units. */
const grapesOf = ({ html }: Drawing) =>
  [...html.matchAll(/<circle ([^>]*)>/g)]
    .filter(([, all = ""]) => all.includes(`fill="${GRAPE}"`))
    .map(([, all = ""]) => {
      const read = (key: string) => Number(new RegExp(`\\b${key}="([^"]*)"`).exec(all)?.[1]);
      return { x: read("cx"), y: read("cy"), r: read("r"), line: read("stroke-width") };
    });

interface Painted {
  /** Where it is in its drawing, whatever it is painted with. */
  place: string;
  /** Its stroke in pixels of the piece. */
  line: number;
  isEdge: boolean;
  isStroke: boolean;
}

/** Every shape of a drawing of a character, without the shades that stay inside another one. */
function shapesOf({ html, box }: Drawing): Painted[] {
  const shown = Number(/viewBox="\S+ \S+ (\S+)/.exec(html)?.[1]);
  const strokes = new Set<string>(EMILIA_STROKES);
  const root = { place: "", line: 2.8, scale: box.width / shown, within: [] as string[] };
  const open = [{ ...root, stroke: "currentColor" }];
  const shapes: Painted[] = [];
  for (const [, closes, name = "", all = "", ends] of html.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>/g)) {
    if (closes) {
      open.pop();
      continue;
    }
    const outer = open.at(-1) as (typeof open)[number];
    const read = (key: string) => new RegExp(`\\s${key}="([^"]*)"`).exec(all)?.[1];
    const transform = read("transform") ?? "";
    const own = {
      place: `${outer.place} ${transform}`,
      line: Number(read("stroke-width") ?? outer.line),
      stroke: read("stroke") ?? outer.stroke,
      scale: outer.scale * Math.abs(Number(/scale\((-?[\d.]+)/.exec(transform)?.[1] ?? 1)),
      within: [...outer.within, name, read("clip-path") ? "clipPath" : "", read("class") ?? ""],
    };
    if (!ends) open.push(own);
    if (/^(path|circle|ellipse|rect)$/.test(name) && !own.within.includes("clipPath")) {
      const drawn = ["d", "cx", "cy", "r", "rx", "ry"].map(read);
      shapes.push({
        place: `${own.place} ${drawn}`.replace(/\s+/g, " "),
        line: own.stroke === "none" ? 0 : own.line * own.scale,
        isEdge: own.within.includes("edge"),
        isStroke: own.within.some((part) => strokes.has(part)),
      });
    }
  }
  return shapes;
}

/** The thickest line at each place. */
function linesOf(shapes: readonly Painted[]): Map<string, number> {
  const lines = new Map<string, number>();
  for (const { place, line } of shapes) lines.set(place, Math.max(lines.get(place) ?? 0, line));
  return lines;
}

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
          for (const row of rowsOf(block)) {
            expect(overlap(box, row), `${drawing.id} over ${block.id}`).toBe(false);
          }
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
    expect(drawn.filter(({ id: name }) => PLACES.test(name)).length).toBeLessThanOrEqual(1);
  });

  it.each(cases)("cuts out everyone in $id with one even edge in $name with $text", (test) => {
    const { blocks, frame } = sheetOf(test.id, test.piece, test.format);
    const drawings = blocks.filter((block): block is Drawing => block.kind === "drawing");
    let seen = 0;
    for (const drawing of drawings) {
      if (!drawing.html.includes('class="edge"')) continue;
      const shapes = shapesOf(drawing);
      const edges = linesOf(shapes.filter(({ isEdge }) => isEdge));
      const art = shapes.filter(({ isEdge }) => !isEdge);
      expect(shapes.some(({ isEdge, isStroke }) => isEdge && isStroke)).toBe(false);
      for (const [place, line] of linesOf(art.filter(({ isStroke }) => !isStroke))) {
        const width = ((edges.get(place) ?? 0) - line) / 2;
        expect(width, `${drawing.id}: ${place}`).toBeCloseTo(edgeOf(frame.unit), 0);
        seen += 1;
      }
    }
    if (test.id === "greeting") expect(seen).toBeGreaterThan(10);
  });

  it.each(FORMATS)("leaves her feet and the empty chair in sight in %s", (_name, format) => {
    for (const piece of Object.values(casesOf("greeting"))) {
      const { blocks } = sheetOf("greeting", piece, format);
      const art = blocks.filter(
        (block): block is Drawing => "role" in block && block.role === "art",
      );
      const [middle, ...none] = art.find(({ id }) => id === "emilia")?.stands?.slice(-1) ?? [];
      expect(none).toEqual([]);
      // In the train and in the boat they do not show.
      if (!middle || /goodbye|ship/.test(piece.fields.drawing ?? "")) continue;
      for (const { id, box } of art.filter((drawing) => drawing.id !== "emilia")) {
        expect(rightOf(box), `${id} in ${piece.fields.drawing}`).toBeLessThan(
          middle.x - middle.reach * 0.5,
        );
      }
    }
    for (const piece of Object.values(casesOf("call"))) {
      const { blocks, frame } = sheetOf("call", piece, format);
      const [octopus, crab] = ["octopus", "crab"].map((id) =>
        blocks.find((block): block is Drawing => block.kind === "drawing" && block.id === id),
      );
      expect((crab?.box.left ?? 0) - rightOf((octopus as Drawing).box)).toBeGreaterThan(
        150 * frame.unit,
      );
    }
  });

  // H55, #1420: twelve grapes, one for each bell of midnight in Spain. The two of the crab are apart.
  it.each(FORMATS)("has twelve grapes to count, and two of the crab, in %s", (_name, format) => {
    const { blocks } = sheetOf("greeting", casesOf("greeting").sample as SheetCase, format);
    const grapes = (id: string) =>
      grapesOf(blocks.find((block) => block.kind === "drawing" && block.id === id) as Drawing);
    const inBeak = grapes("emilia").filter(({ x }) => x < 80);
    const inGlass = grapes("emilia").filter(({ x }) => x >= 80);
    expect([inBeak.length, inGlass.length, grapes("crab").length]).toEqual([1, 11, 2]);
    for (const [index, { x, y, r, line }] of inGlass.entries()) {
      const over = inGlass.slice(index + 1);
      const isSeen = (left: number, top: number) =>
        top < RIM - 1.4 &&
        over.every((other) => Math.hypot(left - other.x, top - other.y) > other.r + other.line / 2);
      const steps = Array.from({ length: 21 }, (_, step) => (step / 10 - 1) * (r - line / 2));
      const inside = steps
        .flatMap((across) => steps.map((down) => [across, down] as const))
        .filter(([across, down]) => Math.hypot(across, down) <= r - line / 2);
      const seen = inside.filter(([across, down]) => isSeen(x + across, y + down));
      expect(seen.length / inside.length, `grape ${index + 1}`).toBeGreaterThan(0.55);
    }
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
