import {
  formatInZone,
  instantToWallClock,
  wallClockToInstant,
  zoneOffsetMinutes,
} from "@hackos/shared/event-time";
import { type DateFormat, dateFormat } from "@hackos/shared/intl";
import { getEventTimeZone } from "./event-time";
import type { Translate } from "./i18n";
import { LOCALE_CODES } from "./locale";
import type { Language } from "./types";

// H45/H47: everything here uses the event's time zone, not the browser's.

export function toDatetimeLocal(
  iso: string | null,
  includeSeconds = false,
  timeZone: string = getEventTimeZone(),
): string {
  return instantToWallClock(iso, timeZone, includeSeconds);
}

/** Null when blank or invalid. */
export function fromDatetimeLocal(
  value: string,
  timeZone: string = getEventTimeZone(),
): string | null {
  if (!value) return null;
  return wallClockToInstant(value, timeZone);
}

/** So publication-time fields say which clock a scheduled reveal uses (H45, H48). */
export function getTimeZoneLabel(): string {
  const zone = getEventTimeZone();
  const offsetMinutes = zoneOffsetMinutes(Date.now(), zone);
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  const offset = minutes === 0 ? `${hours}` : `${hours}:${String(minutes).padStart(2, "0")}`;
  return `${zone} (UTC${sign}${offset})`;
}

/** H45/H47. */
export function formatEventClock(value: string | number | Date, locale?: string): string {
  return formatInZone(value, getEventTimeZone(), locale, { hour: "2-digit", minute: "2-digit" });
}

/** Every timestamp goes through these so it uses the event zone and app language (H45/H47). */
const DATE_PRESETS = {
  date: { day: "numeric", month: "short", year: "numeric" },
  /** Explicit fields, not dateStyle/timeStyle, so browsers cannot swap "," for "at". */
  dateTime: {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  },
  dayMonthTime: { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
  dayMonth: { day: "numeric", month: "short" },
  /** Hourly chart buckets. */
  dayMonthHour: { day: "numeric", month: "short", hour: "2-digit" },
  weekdayDayMonthText: { weekday: "short", day: "numeric", month: "short" },
  weekdayDayMonthLong: { weekday: "long", day: "numeric", month: "long" },
  weekdayLong: { weekday: "long" },
  weekdayDay: { weekday: "long", day: "numeric" },
  monthLong: { month: "long" },
  monthYearLong: { month: "long", year: "numeric" },
  dateLong: { day: "numeric", month: "long", year: "numeric" },
  weekdayClock: { weekday: "short", hour: "2-digit", minute: "2-digit" },
  weekdayClock24: { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false },
  weekday: { weekday: "short" },
  weekdayDayMonth: { weekday: "short", day: "2-digit", month: "2-digit" },
  clock: { hour: "2-digit", minute: "2-digit" },
  clock24: { hour: "2-digit", minute: "2-digit", hour12: false },
  /** Used by exports. */
  numericDateTime24: {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

type DatePreset = keyof typeof DATE_PRESETS;

export function eventDateFormat(
  language: Language,
  preset: DatePreset,
  timeZone: string = getEventTimeZone(),
): DateFormat {
  return dateFormat(LOCALE_CODES[language], {
    ...DATE_PRESETS[preset],
    timeZone,
  });
}

/** "" when missing or not a date. */
export function formatEventDate(
  value: string | number | Date | null | undefined,
  language: Language,
  preset: DatePreset,
  timeZone: string = getEventTimeZone(),
): string {
  return formatInZone(value, timeZone, LOCALE_CODES[language], DATE_PRESETS[preset]);
}

/** The two halves of "on Sunday 9 at 10:00", in the event's time. */
export const eventMoment = (language: Language) => ({
  clock: (instant: string) => formatEventDate(instant, language, "clock"),
  day: (instant: string) => formatEventDate(instant, language, "weekdayDay"),
});

/** "" for a non-positive or invalid span. */
export function formatHoursMinutes(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return "";
  const rounded = Math.round(totalMinutes);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
}

export function formatDurationMinutes(minutes: number, t: Translate): string {
  if (minutes < 60) return t("presenceMinutesValue", { minutes });
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder === 0
    ? t("presenceWholeHoursValue", { hours })
    : t("presenceHoursMinutesValue", { hours, minutes: remainder });
}

/**
 * `datetime-local` values carry no timezone. H45/H47: the settings form passes the
 * zone being edited so the same wall clock is reinterpreted in it.
 */
export function toLocalInputValue(
  iso: string | null,
  timeZone: string = getEventTimeZone(),
): string {
  return toDatetimeLocal(iso, false, timeZone);
}

export function fromLocalInputValue(
  value: string,
  timeZone: string = getEventTimeZone(),
): string | null {
  return fromDatetimeLocal(value, timeZone);
}
