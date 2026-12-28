import enCommon from "@hackos/shared/locales/en/common.json";
import en from "@hackos/shared/locales/en/mobile.json";
import esCommon from "@hackos/shared/locales/es/common.json";
import es from "@hackos/shared/locales/es/mobile.json";
import glCommon from "@hackos/shared/locales/gl/common.json";
import gl from "@hackos/shared/locales/gl/mobile.json";
import { TILE_LABEL } from "@/components/action-tile";

jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));

/** The advance of each letter in the tile's font, SF Pro Semibold at 13 pt, as AppKit measures it. */
const ADVANCES: [number, string][] = [
  [3.4, " "],
  [3.5, "ijí"],
  [3.6, "l"],
  [3.8, "IÍ"],
  [5.0, "f"],
  [5.1, "t"],
  [5.3, "r"],
  [7.1, "s"],
  [7.2, "xz"],
  [7.3, "v"],
  [7.4, "acyáJ"],
  [7.5, "kL"],
  [7.6, "eéF"],
  [7.8, "oó"],
  [7.9, "hnuúñEÉ"],
  [8.1, "g"],
  [8.2, "bdpq"],
  [8.4, "T"],
  [8.5, "PS"],
  [8.6, "Z"],
  [8.8, "BR"],
  [8.9, "KY"],
  [9.1, "V"],
  [9.2, "AXÁ"],
  [9.4, "C"],
  [9.5, "D"],
  [9.7, "GUÚ"],
  [9.8, "NÑ"],
  [9.9, "H"],
  [10.1, "OQÓ"],
  [10.6, "w"],
  [11.6, "M"],
  [11.7, "m"],
  [12.8, "W"],
];
const WIDTHS = new Map(ADVANCES.flatMap(([width, letters]) => [...letters].map((l) => [l, width])));

const widthOf = (label: string) =>
  [...label].reduce((total, letter) => total + (WIDTHS.get(letter) ?? Number.NaN), 0);

/** The four of someone who runs the activity (`planActivityActions`), side by side on a phone. */
const TILES = [
  "edit",
  "scheduleScannerAction",
  "scheduleRemindMe",
  "scheduleReminderSet",
  "scheduleStaffAction",
] as const;

const LANGUAGES = {
  en: { ...enCommon, ...en },
  es: { ...esCommon, ...es },
  gl: { ...glCommon, ...gl },
};

it.each(Object.entries(LANGUAGES))("four tiles are not cut in %s (H45, H55)", (_, copy) => {
  const cut = TILES.map((key) => copy[key]).filter((label) => !(widthOf(label) <= TILE_LABEL));
  expect(cut).toEqual([]);
});

it("tells a label that would be cut", () => {
  expect(widthOf("Remind me")).toBeGreaterThan(TILE_LABEL);
});
