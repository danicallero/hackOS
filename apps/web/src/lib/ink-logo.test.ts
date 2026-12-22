import { describe, expect, it } from "vitest";
import { inkLogo } from "./ink-logo";

const SIZE = 40;
type Pixel = [number, number, number, number];
const CLEAR: Pixel = [0, 0, 0, 0];
const WHITE: Pixel = [255, 255, 255, 255];
const BLUE: Pixel = [20, 60, 200, 255];
const RED: Pixel = [220, 30, 30, 255];
const BLACK: Pixel = [0, 0, 0, 255];

const inside = (x: number, y: number, margin: number) =>
  Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y) >= margin;

function convert(at: (x: number, y: number) => Pixel) {
  const data = Array.from({ length: SIZE * SIZE }, (_, i) =>
    at(i % SIZE, Math.floor(i / SIZE)),
  ).flat();
  const result = inkLogo(new Uint8ClampedArray(data), SIZE, SIZE);
  const alpha = (x: number, y: number) => result?.pixels[(y * SIZE + x) * 4 + 3] ?? -1;
  return { result, alpha };
}

describe("inkLogo", () => {
  it.each([
    ["white", WHITE, BLUE],
    ["coloured", BLUE, WHITE],
    ["black", BLACK, WHITE],
  ])("drops a flat %s background and keeps the mark", (_, background, mark) => {
    const { result, alpha } = convert((x, y) => (inside(x, y, 12) ? mark : background));
    expect(alpha(2, 2)).toBe(0);
    expect(alpha(20, 20)).toBe(255);
    expect(result?.box).toEqual({ x: 12, y: 12, width: 16, height: 16 });
  });

  it("drops a box that sits inside transparent margins", () => {
    const { alpha } = convert((x, y) =>
      inside(x, y, 12) ? WHITE : inside(x, y, 5) ? BLUE : CLEAR,
    );
    expect(alpha(7, 7)).toBe(0);
    expect(alpha(20, 20)).toBe(255);
  });

  it("keeps white details open inside a badge", () => {
    const radius = (x: number, y: number) => Math.hypot(x - 19.5, y - 19.5);
    const { alpha } = convert((x, y) =>
      radius(x, y) < 6 ? WHITE : radius(x, y) < 18 ? BLUE : CLEAR,
    );
    expect(alpha(20, 20)).toBe(0);
    expect(alpha(20, 5)).toBe(255);
  });

  const twoMarks = (left: Pixel, right: Pixel) => (x: number, y: number) =>
    y < 14 || y > 25 ? CLEAR : x > 3 && x < 16 ? left : x > 23 && x < 36 ? right : CLEAR;

  it("keeps two colours apart, and both visible", () => {
    const { alpha, result } = convert(twoMarks(BLACK, RED));
    expect(result?.light).toBe(false);
    expect(alpha(8, 20)).toBe(255);
    expect(alpha(30, 20)).toBeGreaterThan(130);
    expect(alpha(30, 20)).toBeLessThan(240);
  });

  it("keeps a white wordmark next to a coloured symbol", () => {
    const { alpha, result } = convert(twoMarks(WHITE, RED));
    expect(result?.light).toBe(true);
    expect(alpha(8, 20)).toBe(255);
    expect(alpha(30, 20)).toBeGreaterThan(130);
  });

  it("leaves photos, gradients and empty images alone", () => {
    expect(convert((x) => [x * 6, 255 - x * 6, 90, 255]).result).toBeNull();
    expect(convert(() => CLEAR).result).toBeNull();
    expect(convert(() => BLUE).result).toBeNull();
  });
});
