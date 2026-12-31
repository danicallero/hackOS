import { describe, expect, it } from "vitest";
import { HANDLES, moveBox, resizeBox, snapLines } from "./design-geometry";

const box = { left: 200, top: 300, width: 400, height: 200 };
const lines = snapLines("square", []);
const free = { lines, reach: 0, keepsRatio: false, fromCenter: false };

describe("moving a layer of a design (H55, #1420)", () => {
  it("goes where it is taken, in whole pixels", () => {
    expect(moveBox(box, { x: 10.4, y: -3.6 }, { lines, reach: 0 })).toEqual({
      box: { ...box, left: 210, top: 296 },
      guides: [],
    });
  });

  it("stops at the middle, the margins and the edges, each axis by itself", () => {
    const middle = moveBox(box, { x: 137, y: 50 }, { lines, reach: 6 });
    expect(middle).toEqual({
      box: { ...box, left: 340, top: 350 },
      guides: [{ axis: "x", at: 540 }],
    });
    const margins = moveBox(box, { x: -123, y: -216 }, { lines, reach: 6 });
    expect(margins.box).toMatchObject({ left: 80, top: 80 });
    expect(moveBox(box, { x: 484, y: 0 }, { lines, reach: 6 }).box.left).toBe(680);
  });

  it("lines up with other layers and takes the nearest line", () => {
    const other = { left: 77, top: 0, width: 50, height: 50 };
    const near = snapLines("square", [other]);
    expect(moveBox(box, { x: -122, y: 0 }, { lines: near, reach: 6 }).box.left).toBe(77);
  });

  it("does not reach farther than it is told", () => {
    expect(moveBox(box, { x: -113, y: 0 }, { lines, reach: 6 }).box.left).toBe(87);
  });
});

describe("resizing a layer of a design (H55, #1420)", () => {
  it("has the eight handles", () => expect(HANDLES).toHaveLength(8));

  it("moves only the edges of the handle", () => {
    expect(resizeBox(box, { x: 1, y: 0 }, { x: 50, y: 90 }, free).box).toEqual({
      ...box,
      width: 450,
    });
    expect(resizeBox(box, { x: -1, y: -1 }, { x: 50, y: -20 }, free).box).toEqual({
      ...{ left: 250, top: 280, width: 350, height: 220 },
    });
  });

  it("never turns inside out", () => {
    const { box: small } = resizeBox(box, { x: -1, y: 1 }, { x: 900, y: -900 }, free);
    expect(small).toEqual({ left: 592, top: 300, width: 8, height: 8 });
  });

  it("keeps the proportions from a corner and from a side", () => {
    const kept = { ...free, keepsRatio: true };
    expect(resizeBox(box, { x: 1, y: 1 }, { x: 200, y: 10 }, kept).box).toEqual({
      ...box,
      ...{ width: 600, height: 300 },
    });
    expect(resizeBox(box, { x: 1, y: 0 }, { x: 200, y: 0 }, kept).box).toEqual({
      ...{ left: 200, top: 250, width: 600, height: 300 },
    });
  });

  it("grows to both sides from the middle", () => {
    const { box: grown } = resizeBox(
      box,
      { x: 1, y: 0 },
      { x: 50, y: 0 },
      { ...free, fromCenter: true },
    );
    expect(grown).toEqual({ ...box, left: 150, width: 500 });
  });

  it("stops the edge that moves at a line and leaves the opposite one still", () => {
    const { box: grown, guides } = resizeBox(
      box,
      { x: 1, y: 1 },
      { x: 397, y: 38 },
      { ...free, reach: 6 },
    );
    expect(grown).toEqual({ left: 200, top: 300, width: 800, height: 240 });
    expect(guides).toEqual([
      { axis: "x", at: 1000 },
      { axis: "y", at: 540 },
    ]);
  });

  it("only shows the line that decided the size when it keeps the proportions", () => {
    const { guides } = resizeBox(
      box,
      { x: 1, y: 1 },
      { x: 397, y: 38 },
      { ...free, reach: 6, keepsRatio: true },
    );
    expect(guides).toEqual([{ axis: "x", at: 1000 }]);
  });
});
