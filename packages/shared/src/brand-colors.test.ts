import { describe, expect, it } from "vitest";
import { brandColorChangesSchema, unreadableBrandPairs } from "./brand-colors.js";

describe("the colors of an edition's brand (#2138)", () => {
  it("reads every text in the colors hackOS has", () => {
    expect(unreadableBrandPairs({})).toEqual([]);
  });

  it("says which texts would be hard to read", () => {
    expect(unreadableBrandPairs({ accent: "#ff7755" })).toEqual([["light", "accent"]]);
    expect(unreadableBrandPairs({ dark: "#8899aa" })).toEqual([
      ["dark", "light"],
      ["dark", "sky"],
      ["dark", "highlight"],
    ]);
  });

  it.each(["#FFFFFF", "#fff", "red", "#12345g"])("refuses %s", (dark) => {
    expect(brandColorChangesSchema.safeParse({ dark }).success).toBe(false);
  });

  it("refuses a color no template has", () => {
    expect(brandColorChangesSchema.safeParse({ navy: "#000000" }).success).toBe(false);
  });
});
