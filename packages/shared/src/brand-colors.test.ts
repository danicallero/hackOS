import { describe, expect, it } from "vitest";
import {
  brandColorChangesSchema,
  brandColorsUnderDark,
  unreadableBrandPairs,
} from "./brand-colors.js";

describe("the colors of an edition's brand (#2138)", () => {
  it("reads every text in the colors hackOS has", () => {
    expect(unreadableBrandPairs({})).toEqual([]);
  });

  it("says which texts would be hard to read", () => {
    expect(unreadableBrandPairs({ accent: "#ff7755" })).toEqual([
      ["light", "accent"],
      ["accent", "sky"],
    ]);
    expect(unreadableBrandPairs({ dark: "#8899aa" })).toEqual([
      ["dark", "light"],
      ["dark", "sky"],
      ["dark", "highlight"],
      ["beacon", "dark"],
    ]);
  });

  it("reads the light of the beacon over the lightest tint of the dark color", () => {
    expect(unreadableBrandPairs({ dark: "#005f73" })).toEqual([
      ["dark", "sky"],
      ["beacon", "dark"],
    ]);
  });

  it("keeps the dark color under the others, although their contrast is enough", () => {
    expect(brandColorsUnderDark({})).toEqual([]);
    const inverted = {
      ...{ dark: "#ffffff", light: "#101010", sky: "#1f3a5f" },
      ...{ accent: "#ff9a80", highlight: "#6b4400" },
    };
    expect(brandColorsUnderDark(inverted)).toEqual(["light", "sky", "highlight"]);
  });

  it.each(["#FFFFFF", "#fff", "red", "#12345g"])("refuses %s", (dark) => {
    expect(brandColorChangesSchema.safeParse({ dark }).success).toBe(false);
  });

  it("refuses a color no template has", () => {
    expect(brandColorChangesSchema.safeParse({ navy: "#000000" }).success).toBe(false);
  });
});
