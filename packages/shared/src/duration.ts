/** Thin, so a unit stays closer to its number than the next figure does: "2 h 40 min". */
const UNIT_SPACE = "\u2009";

export function withUnit(value: number, unit: "d" | "h" | "min" | "s"): string {
  return `${value}${UNIT_SPACE}${unit}`;
}

/** Whole minutes: "34 min", "2 h", "2 h 34 min". */
export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (!hours) return withUnit(minutes, "min");
  return minutes ? `${withUnit(hours, "h")} ${withUnit(minutes, "min")}` : withUnit(hours, "h");
}

/** A countdown redrawn every second. It keeps both units, so its width does not jump at a zero. */
export function formatCountdown(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  return hours
    ? `${withUnit(hours, "h")} ${withUnit(minutes, "min")}`
    : `${withUnit(minutes, "min")} ${withUnit(totalSeconds % 60, "s")}`;
}
