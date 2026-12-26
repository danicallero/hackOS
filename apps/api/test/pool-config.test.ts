import { describe, expect, it } from "vitest";
import { isTimeoutError } from "../src/lib/db-errors.js";

describe("database timeout errors (#540)", () => {
  it("isTimeoutError classifies statement_timeout and idle-in-transaction codes only", () => {
    expect(isTimeoutError({ code: "57014" })).toBe(true);
    expect(isTimeoutError({ code: "25P03" })).toBe(true);
    expect(isTimeoutError({ code: "23505" })).toBe(false);
    expect(isTimeoutError(new Error("boom"))).toBe(false);
    expect(isTimeoutError(null)).toBe(false);
  });
});
