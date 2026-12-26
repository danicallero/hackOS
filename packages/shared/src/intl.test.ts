import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatDateRangeInZone, formatInZone } from "./event-time.js";
import { dateFormat, intlLocales, joinNames } from "./intl.js";

const at = (month: number, day = 7) => new Date(Date.UTC(2026, month, day, 12));
const word = (date: Date, options: Intl.DateTimeFormatOptions) =>
  dateFormat("gl-ES", { ...options, timeZone: "UTC" }).format(date);

// Node has the Galician data that Chromium lacks, so it knows the right words.
const months = [...Array(12).keys()].flatMap((month) =>
  (["long", "short"] as const).map((style) => ({
    date: at(month),
    options: { month: style, day: "numeric" } as const,
    type: "month",
  })),
);
const weekdays = [...Array(7).keys()].flatMap((day) =>
  (["long", "short"] as const).map((style) => ({
    date: at(0, day + 1),
    options: { weekday: style } as const,
    type: "weekday",
  })),
);
const expected = [...months, ...weekdays].map(({ date, options, type }) => ({
  date,
  options,
  name: new Intl.DateTimeFormat("gl", { ...options, timeZone: "UTC" })
    .formatToParts(date)
    .find((part) => part.type === type)?.value as string,
}));

describe("in a browser without Galician data (H50)", () => {
  beforeEach(() => {
    vi.spyOn(Intl.DateTimeFormat, "supportedLocalesOf").mockReturnValue([]);
    vi.spyOn(Intl.ListFormat, "supportedLocalesOf").mockReturnValue([]);
  });
  afterEach(() => vi.restoreAllMocks());

  it("names every month and weekday in Galician", () => {
    expect(expected.map(({ date, options }) => word(date, options))).toEqual(
      expected.map(({ name }) => expect.stringContaining(name)),
    );
  });

  it("writes whole dates and ranges", () => {
    expect(word(at(11, 28), { dateStyle: "full" })).toBe("luns, 28 de decembro de 2026");
    expect(formatInZone(at(8), "UTC", "gl-ES", { month: "long" })).toBe("setembro");
    expect(formatDateRangeInZone(at(0).toISOString(), at(1).toISOString(), "UTC", "gl-ES")).toMatch(
      /^7 de xaneiro\s–\s7 de febreiro de 2026$/,
    );
  });

  it("joins names", () => {
    expect(joinNames("gl", ["Ana", "Brais", "Carme"])).toBe("Ana, Brais e Carme");
    expect(joinNames("gl", ["Ana"])).toBe("Ana");
  });

  it("leaves the other languages alone", () => {
    expect(dateFormat("en-GB", { month: "long", timeZone: "UTC" }).format(at(0))).toBe("January");
    expect(joinNames("es", ["Ana", "Brais"])).toBe("Ana y Brais");
  });
});

it("asks for Spanish, not the browser's language, where only the name is missing", () => {
  expect(intlLocales("gl-ES")).toEqual(["gl-ES", "es-ES"]);
  expect(intlLocales("en-GB")).toEqual(["en-GB"]);
});

describe("joinNames on the phone, whose engine has no Intl.ListFormat (#2089)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["es", ["gallego", "inglés"]],
    ["es", ["Ana", "Brais", "Carme"]],
    ["es", ["agua", "hielo"]],
    ["en", ["Ana", "Brais"]],
    ["en", ["Ana", "Brais", "Carme"]],
    ["en", ["Ana"]],
    ["es", []],
  ])("writes the same list in %s: %j", (locale, names) => {
    const expected = new Intl.ListFormat(locale, { type: "conjunction" }).format(names);
    vi.stubGlobal("Intl", { ...Intl, ListFormat: undefined });
    expect(joinNames(locale, names)).toBe(expected);
  });

  it("writes it in Galician", () => {
    vi.stubGlobal("Intl", { ...Intl, ListFormat: undefined });
    expect(joinNames("gl", ["galego", "inglés"])).toBe("galego e inglés");
  });
});
