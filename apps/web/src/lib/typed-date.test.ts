import { describe, expect, it } from "vitest";
import {
  addMonths,
  formatDay,
  monthWeeks,
  parseTypedDay,
  parseTypedTime,
  weekdayNames,
} from "./typed-date";

describe("a day as people type it (H45, H47)", () => {
  it.each([
    "23/12/2026",
    "23-12-26",
    "23.12.2026",
    "23 12 2026",
    "2026-12-23",
    "23 dic 2026",
    "23 de diciembre de 2026",
    "23 decembro 2026",
    "Dec 23, 2026",
    "23/12",
    "23 dic",
  ])("reads %s", (text) => {
    expect(parseTypedDay(text, 2026)).toBe("2026-12-23");
  });

  it.each([
    "",
    "hola",
    "23",
    "12/23/2026",
    "31/02/2026",
    "23/12/202",
    "1 m 2026",
    "2026-13-01",
  ])("does not guess %s", (text) => {
    expect(parseTypedDay(text, 2026)).toBeNull();
  });

  it("reads back every day it writes, in the three languages", () => {
    for (const language of ["es", "gl", "en"] as const)
      for (let month = 1; month <= 12; month++) {
        const day = `2027-${String(month).padStart(2, "0")}-09`;
        expect(parseTypedDay(formatDay(day, language), 2026)).toBe(day);
      }
  });
});

describe("a time as people type it", () => {
  it.each([
    ["9", "09:00"],
    ["9:5", "09:05"],
    ["9,30", "09:30"],
    ["9h", "09:00"],
    ["9:", "09:00"],
    ["0", "00:00"],
    [" 2345 ", "23:45"],
    ["930", "09:30"],
    ["0930", "09:30"],
    ["9.30", "09:30"],
    ["9h30", "09:30"],
    ["21:30:15", "21:30:15"],
    ["12:30 PM", "12:30"],
    ["12:30 am", "00:30"],
    ["9:05 p. m.", "21:05"],
  ])("reads %s", (text, time) => {
    expect(parseTypedTime(text)).toBe(time);
  });

  it.each([
    "",
    "24:00",
    "9:60",
    "13 pm",
    "12:30:60",
    "2475",
    "12345",
    "noon",
  ])("does not guess %s", (text) => {
    expect(parseTypedTime(text)).toBeNull();
  });
});

describe("the month grid", () => {
  it("starts on Monday and covers whole weeks", () => {
    const weeks = monthWeeks("2027-02-12");
    expect(weeks).toHaveLength(4);
    expect(weeks[0][0]).toBe("2027-02-01");
    expect(monthWeeks("2026-12-23")[0][0]).toBe("2026-11-30");
    expect(monthWeeks("2026-12-23").at(-1)?.at(-1)).toBe("2027-01-03");
    expect(weekdayNames("en").map(({ long }) => long)[0]).toBe("Monday");
  });

  it("keeps a month step inside the next month", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2028-02-29", -12)).toBe("2027-02-28");
  });
});
