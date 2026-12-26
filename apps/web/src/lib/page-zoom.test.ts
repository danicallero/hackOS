import { describe, expect, it } from "vitest";
import { pageZoomInverse } from "./page-zoom";

describe("pageZoomInverse (H55)", () => {
  it("undoes a page zoom below 100 %", () => {
    expect(pageZoomInverse(524, 393)).toBe(1.34);
    expect(16 * 0.75 * pageZoomInverse(524, 393)).toBeGreaterThanOrEqual(16);
  });

  it("leaves fields alone at 100 % and above", () => {
    expect(pageZoomInverse(393, 393)).toBe(1);
    expect(pageZoomInverse(262, 393)).toBe(1);
  });

  it("ignores a window without a size", () => {
    expect(pageZoomInverse(393, 0)).toBe(1);
  });
});
