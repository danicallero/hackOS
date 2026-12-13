import { describe, expect, it } from "vitest";
import { answerValues } from "./response-filters";

describe("response answer filters (H13)", () => {
  it("preserves exact choices, false, zero and historical numeric IDs", () => {
    expect(answerValues(["a", "ab", 42])).toEqual(["a", "ab", "42"]);
    expect(answerValues(false)).toEqual(["false"]);
    expect(answerValues(0)).toEqual(["0"]);
    expect(answerValues(null)).toEqual([]);
    expect(answerValues([])).toEqual([]);
    expect(answerValues({ city: "A Coruña", country: "Spain" })).toEqual(["A Coruña, Spain"]);
  });
});
