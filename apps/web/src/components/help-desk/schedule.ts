import { instantToWallClock, wallClockToInstant } from "@hackos/shared/event-time";
import { type AvailabilityInterval, MAX_INTERVAL_MS } from "@hackos/shared/help-desk";

/** H62, H67: every day and clock is the event's wall clock, never the browser's (H45, H47). */

export const DAY_MINUTES = 1440;

export interface DayInterval extends AvailabilityInterval {
  start: number;
  /** Clipped to the day for the timeline. */
  end: number;
  nextDay: boolean;
}

export interface ScheduleDay {
  day: string;
  intervals: DayInterval[];
}

const minutesOf = (wall: string) => Number(wall.slice(11, 13)) * 60 + Number(wall.slice(14, 16));

export function eventDay(iso: string, timeZone: string): string {
  return instantToWallClock(iso, timeZone).slice(0, 10);
}

export function minuteOfDay(iso: string, timeZone: string): number {
  const wall = instantToWallClock(iso, timeZone);
  return wall ? minutesOf(wall) : 0;
}

/** Noon is safe for formatting the day's name. */
export function dayInstant(day: string, timeZone: string): string {
  return wallClockToInstant(`${day}T12:00`, timeZone) ?? `${day}T12:00:00Z`;
}

export function nextDayOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function scheduleDays(intervals: AvailabilityInterval[], timeZone: string): ScheduleDay[] {
  const days = new Map<string, DayInterval[]>();
  const sorted = [...intervals].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  for (const interval of sorted) {
    const startWall = instantToWallClock(interval.startsAt, timeZone);
    const endWall = instantToWallClock(interval.endsAt, timeZone);
    if (!startWall || !endWall) continue;
    const day = startWall.slice(0, 10);
    const nextDay = endWall.slice(0, 10) !== day;
    const list = days.get(day) ?? [];
    list.push({
      ...interval,
      start: minutesOf(startWall),
      end: nextDay ? DAY_MINUTES : minutesOf(endWall),
      nextDay,
    });
    days.set(day, list);
  }
  return [...days].map(([day, list]) => ({ day, intervals: list }));
}

/** An end at or before the start is an overnight shift. */
export function intervalFrom(
  day: string,
  from: string,
  to: string,
  timeZone: string,
): AvailabilityInterval | null {
  if (!day || !from || !to) return null;
  const startsAt = wallClockToInstant(`${day}T${from}`, timeZone);
  const endDay = to <= from ? nextDayOf(day) : day;
  const endsAt = wallClockToInstant(`${endDay}T${to}`, timeZone);
  return startsAt && endsAt ? { startsAt, endsAt } : null;
}

export type IntervalProblem = "tooLong" | "overlap";

/** Mirrors the API's refusal (H62). */
export function intervalProblem(
  candidate: AvailabilityInterval,
  existing: AvailabilityInterval[],
): IntervalProblem | null {
  const start = Date.parse(candidate.startsAt);
  const end = Date.parse(candidate.endsAt);
  if (end - start > MAX_INTERVAL_MS) return "tooLong";
  const overlaps = existing.some(
    (other) => Date.parse(other.startsAt) < end && start < Date.parse(other.endsAt),
  );
  return overlaps ? "overlap" : null;
}

export function durationMinutes(interval: AvailabilityInterval): number {
  return Math.round((Date.parse(interval.endsAt) - Date.parse(interval.startsAt)) / 60_000);
}

/** Overlapping or touching stretches are absorbed. */
export function mergeInterval(
  existing: AvailabilityInterval[],
  candidate: AvailabilityInterval,
): AvailabilityInterval[] {
  let start = Date.parse(candidate.startsAt);
  let end = Date.parse(candidate.endsAt);
  let kept = existing;
  for (let changed = true; changed; ) {
    changed = false;
    const rest: AvailabilityInterval[] = [];
    for (const other of kept) {
      const otherStart = Date.parse(other.startsAt);
      const otherEnd = Date.parse(other.endsAt);
      if (otherStart <= end && start <= otherEnd) {
        start = Math.min(start, otherStart);
        end = Math.max(end, otherEnd);
        changed = true;
      } else {
        rest.push(other);
      }
    }
    kept = rest;
  }
  return [
    ...kept,
    { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() },
  ].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

export function daysFrom(first: string, last: string): string[] {
  const days: string[] = [];
  for (let day = first; day && day <= last && days.length < 60; day = nextDayOf(day))
    days.push(day);
  return days;
}
