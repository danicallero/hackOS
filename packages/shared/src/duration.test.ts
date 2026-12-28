import { describe, expect, it } from "vitest";
import { formatCountdown, formatMinutes, withUnit } from "./duration.js";

const plain = (text: string) => text.replaceAll("\u2009", " ");

describe("durations (#966)", () => {
  it("sets the unit apart from its number, closer than the next figure", () => {
    expect(withUnit(2, "d")).toBe("2\u2009d");
    expect(formatMinutes(154)).toBe("2\u2009h 34\u2009min");
  });

  it.each([
    [0, "0 min"],
    [34, "34 min"],
    [60, "1 h"],
    [65, "1 h 5 min"],
    [862, "14 h 22 min"],
  ])("writes %i minutes as %s", (total, text) => {
    expect(plain(formatMinutes(total))).toBe(text);
  });

  it.each([
    [11_100, "3 h 5 min"],
    [3_600, "1 h 0 min"],
    [245, "4 min 5 s"],
    [240, "4 min 0 s"],
    [9, "0 min 9 s"],
  ])("counts %i seconds down as %s, without a leading zero", (total, text) => {
    expect(plain(formatCountdown(total))).toBe(text);
  });
});
