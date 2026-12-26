import { deviceUses24Hour } from "@/lib/clock-options";

/** "12:30 AM" in bold is 4.9 times its font size, the widest a clock label gets. */
const TWELVE_HOUR_EMS = 5.2;
const TWENTY_FOUR_HOUR_EMS = 3.4;

/**
 * Width of a column of clock times (H48, H55, #2002). It must not come from a sample time: AM is
 * wider than PM. `fontScale` is the one the label is drawn at, after any cap.
 */
export function timeColumnWidth(fontSize: number, fontScale: number, minWidth = 0): number {
  const ems = deviceUses24Hour() === true ? TWENTY_FOUR_HOUR_EMS : TWELVE_HOUR_EMS;
  return Math.ceil(Math.max(minWidth, fontSize * ems) * fontScale);
}
