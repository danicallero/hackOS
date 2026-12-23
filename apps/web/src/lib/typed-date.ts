import { formatEventDate } from "@/lib/datetime";
import { LANGS } from "@/lib/locale";
import { normalizeSearchText } from "@/lib/search-text";
import type { Language } from "@/lib/types";

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

/** A calendar day, `YYYY-MM-DD`. It has no zone, so its arithmetic runs in UTC. */
export const dayToUtc = (day: string) => new Date(`${day}T00:00:00Z`);
export const utcToDay = (date: Date) => date.toISOString().slice(0, 10);

export function addDays(day: string, amount: number): string {
  const date = dayToUtc(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return utcToDay(date);
}

/** Stays in the target month: a month after 31 January is 28 February. */
export function addMonths(day: string, amount: number): string {
  const date = dayToUtc(day);
  const wanted = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + amount);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(wanted, last));
  return utcToDay(date);
}

/** The month of `day` in whole weeks from Monday, with the days of its neighbours. */
export function monthWeeks(day: string): string[][] {
  const first = `${day.slice(0, 8)}01`;
  const start = addDays(first, -((dayToUtc(first).getUTCDay() + 6) % 7));
  const nextMonth = addMonths(first, 1);
  const weeks: string[][] = [];
  for (let monday = start; monday < nextMonth; monday = addDays(monday, 7))
    weeks.push(Array.from({ length: 7 }, (_, index) => addDays(monday, index)));
  return weeks;
}

function day(year: number, month: number, date: number): string | null {
  const text = `${pad(year, 4)}-${pad(month)}-${pad(date)}`;
  const parsed = dayToUtc(text);
  return Number.isNaN(parsed.getTime()) || utcToDay(parsed) !== text ? null : text;
}

let monthNames: { name: string; month: number }[] | undefined;
function monthNamed(text: string): number | null {
  monthNames ??= LANGS.flatMap((language) =>
    Array.from({ length: 12 }, (_, index) => ({
      name: normalizeSearchText(
        formatEventDate(new Date(Date.UTC(2026, index, 1)), language, "monthLong", "UTC"),
      ),
      month: index + 1,
    })),
  );
  const months = new Set(
    monthNames.filter(({ name }) => name.startsWith(text)).map(({ month }) => month),
  );
  if (months.size === 1) return [...months][0];
  // "sept" is no prefix of the Galician "setembro", nor "set" of the English one.
  return text === "sept" || text === "set" ? 9 : null;
}

/**
 * What a person types for a day: 23/12/2026, 23-12-26, 23 dic, 23 de decembro de 2026 or
 * 2026-12-23. The day goes before the month in our three languages, so 12/23 is not a date.
 */
export function parseTypedDay(raw: string, currentYear: number): string | null {
  const text = normalizeSearchText(raw.trim());
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (iso) return day(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const parts = text.split(/[\s/.,-]+/).filter((part) => part && part !== "de" && part !== "of");
  if (parts.length < 2 || parts.length > 3) return null;
  const [date, month, year] = /^[a-z]/.test(parts[0]) ? [parts[1], parts[0], parts[2]] : parts;
  const monthNumber = /^\d{1,2}$/.test(month) ? Number(month) : monthNamed(month);
  if (!/^\d{1,2}$/.test(date) || !monthNumber) return null;
  if (year === undefined) return day(currentYear, monthNumber, Number(date));
  if (!/^(?:\d{2}|\d{4})$/.test(year)) return null;
  return day(Number(year) + (year.length === 2 ? 2000 : 0), monthNumber, Number(date));
}

/** 9, 930, 9:30, 9.30, 9h30, 21:30:15 or 9:30 pm. The result keeps seconds only when typed. */
export function parseTypedTime(raw: string): string | null {
  const text = raw.trim().toLowerCase();
  const half = /([ap])\.?\s?m\.?$/.exec(text);
  const digits = (half ? text.slice(0, half.index).trimEnd() : text)
    .replace(/[.,;h]/g, ":")
    .replace(/:$/, "");
  const match =
    /^(\d{1,2})(?::(\d{1,2})(?::(\d{1,2}))?)?$/.exec(digits) ?? /^(\d{1,2})(\d{2})$/.exec(digits);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const seconds = match[3] === undefined ? null : Number(match[3]);
  if (half) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (half[1] === "p" ? 12 : 0);
  }
  if (hours > 23 || minutes > 59 || (seconds ?? 0) > 59) return null;
  return [hours, minutes, ...(seconds === null ? [] : [seconds])]
    .map((part) => pad(part))
    .join(":");
}

export const formatDay = (value: string, language: Language) =>
  value ? formatEventDate(dayToUtc(value), language, "date", "UTC") : "";

/** Monday to Sunday: the short name to read and the whole one to say. */
export function weekdayNames(language: Language): { short: string; long: string }[] {
  const name = (date: string, weekday: "short" | "long") =>
    formatEventDate(
      dayToUtc(date),
      language,
      weekday === "short" ? "weekday" : "weekdayLong",
      "UTC",
    );
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays("2026-01-05", index);
    return { short: name(date, "short").replace(".", ""), long: name(date, "long") };
  });
}
