import { describe, expect, it } from "vitest";
import { ordinal } from "./ordinal.js";

describe("ordinal (H38)", () => {
  it("writes a place in English, teens included", () => {
    const places = [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 1000];
    expect(places.map((place) => ordinal(place, "en"))).toEqual(
      "1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 23rd 101st 111th 1000th".split(" "),
    );
  });

  it("writes it in Spanish and Galician", () => {
    expect([ordinal(1, "es"), ordinal(11, "gl")]).toEqual(["1.º", "11.º"]);
  });
});
