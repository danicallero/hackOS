import { describe, expect, it } from "vitest";
import { logoRow } from "../src/blocks/logo-row.js";
import { inside, overlap } from "./layout-checks.js";

const ROOM = { left: 236, top: 38, width: 850, height: 80 };
const UDC = { width: 255, height: 46.5 };
const AMTEGA = { width: 264, height: 64.5 };
const SHAPES = {
  wide: { width: 1200, height: 100 },
  usual: { width: 240, height: 100 },
  square: { width: 300, height: 300 },
  tall: { width: 100, height: 400 },
};

// #2207: the row takes the collaborators of the edition, however many and whatever their shape.
describe("logo row", () => {
  it.each(
    Object.entries(SHAPES).flatMap(([name, shape]) =>
      Array.from({ length: 12 }, (_, index) => [index + 1, name, shape] as const),
    ),
  )("holds %i %s logos apart, whole and in their proportions", (count, _name, shape) => {
    const boxes = logoRow(Array(count).fill(shape), ROOM);
    expect(boxes).toHaveLength(count);
    for (const [index, box] of boxes.entries()) {
      expect(inside(box, ROOM)).toBe(true);
      expect(box.width / box.height).toBeCloseTo(shape.width / shape.height);
      for (const other of boxes.slice(index + 1)) expect(overlap(box, other)).toBe(false);
    }
  });

  it("holds twelve logos of mixed shapes", () => {
    const { wide, usual, square, tall } = SHAPES;
    const boxes = logoRow(
      [wide, usual, square, tall, wide, wide, usual, square, tall, wide, usual, square],
      ROOM,
    );
    for (const box of boxes) expect(inside(box, ROOM)).toBe(true);
  });

  it("draws the two of the 2027 poster on one row, about as large as there", () => {
    const [udc, amtega] = logoRow([UDC, AMTEGA], ROOM);
    expect(udc?.width).toBeGreaterThan(330);
    expect(amtega?.width).toBeGreaterThan(300);
    expect(amtega?.left).toBeGreaterThan((udc?.left ?? 0) + (udc?.width ?? 0));
  });

  it("keeps the order, across and then down", () => {
    const boxes = logoRow(Array(8).fill(SHAPES.usual), ROOM);
    const reading = [...boxes].sort((a, b) => a.top - b.top || a.left - b.left);
    expect(boxes).toEqual(reading);
    expect(new Set(boxes.map(({ top }) => top)).size).toBe(2);
  });

  it("draws nothing without logos", () => {
    expect(logoRow([], ROOM)).toEqual([]);
  });
});
