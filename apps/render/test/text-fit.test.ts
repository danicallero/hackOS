import { describe, expect, it } from "vitest";
import { fitLines, fitSize, textWidth, wrappedLines } from "../src/blocks/text-fit.js";

// #1420: text measured with the fonts' own advances, so templates can shrink what overflows.
describe("text fit", () => {
  it("adds the font's advances, and a full em for characters it does not know", () => {
    expect(textWidth("interBold", "REGISTRATE")).toBeCloseTo(6.29, 2);
    expect(textWidth("arvoBold", "¡INSCRIPCIONES")).toBeCloseTo(8.82, 2);
    expect(textWidth("interBold", "字")).toBe(1);
    expect(textWidth("interBlack", "26–28")).toBeCloseTo(3.36, 2);
    expect(textWidth("interExtrabold", "HACKUDC")).toBeCloseTo(5.195, 3);
    expect(textWidth("interBold", "AB", 0.1)).toBeCloseTo(textWidth("interBold", "AB") + 0.2);
  });

  it("measures an accented letter as the letter", () => {
    expect(textWidth("interBold", "ÁÉÑ")).toBe(textWidth("interBold", "AEN"));
  });

  it("shrinks a line only when it does not fit", () => {
    expect(fitSize("interBold", "Hola", { max: 30, room: 1000 })).toBe(30);
    const size = fitSize("interBold", "Hola", { max: 30, room: 40 });
    expect(textWidth("interBold", "Hola") * size).toBeLessThanOrEqual(40);
    expect(textWidth("interBold", "Hola") * (size + 1)).toBeGreaterThan(40);
    expect(fitSize("interBold", "", { max: 30, room: 0 })).toBe(30);
  });

  it("wraps between words and fits a number of lines", () => {
    const text = "uno dos tres cuatro cinco seis";
    expect(wrappedLines("interRegular", text, { size: 10, room: 1000 })).toBe(1);
    expect(wrappedLines("interRegular", text, { size: 10, room: 60 })).toBeGreaterThan(2);
    const size = fitLines("interRegular", text, { max: 40, room: 200, lines: 2 });
    expect(wrappedLines("interRegular", text, { size, room: 200 })).toBe(2);
    expect(size).toBeLessThan(40);
    const spaced = { max: 40, room: 200, lines: 2, letterSpacing: 0.2 };
    expect(fitLines("interRegular", text, spaced)).toBeLessThan(size);
  });
});
