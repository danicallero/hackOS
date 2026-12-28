import type { Language } from "./locale.js";

const ENGLISH = ["th", "st", "nd", "rd"];

/** H38: a place in a line as it is written: 4th, 4.º. By hand because Hermes has no `Intl.PluralRules`. */
export function ordinal(place: number, language: Language): string {
  if (language !== "en") return `${place}.º`;
  const teen = place % 100 >= 11 && place % 100 <= 13;
  return `${place}${(teen ? null : ENGLISH[place % 10]) ?? "th"}`;
}
