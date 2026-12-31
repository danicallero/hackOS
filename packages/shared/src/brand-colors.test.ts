import { describe, expect, it } from "vitest";
import { brandColorsUnderDark, brandSettingsSchema, unreadableBrandPairs } from "./brand-colors.js";

describe("the colors of a brand (#2138)", () => {
  it("reads every text in the colors hackOS has", () => {
    expect(unreadableBrandPairs({})).toEqual([]);
  });

  it("says which texts would be hard to read", () => {
    expect(unreadableBrandPairs({ accent: "#ff7755" })).toEqual([
      ["light", "accent"],
      ["accent", "sky"],
      ["accent", "highlight"],
    ]);
    expect(unreadableBrandPairs({ dark: "#8899aa" })).toEqual([
      ["dark", "light"],
      ["dark", "sky"],
      ["dark", "highlight"],
    ]);
  });

  it("asks less of what is always written large", () => {
    expect(unreadableBrandPairs({ highlight: "#eebb55" })).not.toContainEqual([
      ...["accent", "highlight"],
    ]);
    expect(unreadableBrandPairs({ highlight: "#d08a3a" })).toContainEqual(["accent", "highlight"]);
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
    expect(brandSettingsSchema.safeParse({ colors: { dark } }).success).toBe(false);
  });

  it("refuses a color no template has, and a setting that does not exist", () => {
    expect(brandSettingsSchema.safeParse({ colors: { navy: "#000000" } }).success).toBe(false);
    expect(brandSettingsSchema.safeParse({ colours: {} }).success).toBe(false);
  });
});
