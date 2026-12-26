import { intlLocales } from "@hackos/shared/intl";
import type { Language } from "./types";

const UNITS = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
] as const;

/** "hace 5 minutos", in the largest unit that fits. */
export function relativeTime(iso: string, now: number, language: Language): string {
  const elapsed = Date.parse(iso) - now;
  const format = new Intl.RelativeTimeFormat(intlLocales(language), { numeric: "auto" });
  for (const [unit, size] of UNITS)
    if (Math.abs(elapsed) >= size) return format.format(Math.trunc(elapsed / size), unit);
  return format.format(0, "second");
}
