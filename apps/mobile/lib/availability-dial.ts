import { endOfEventDay, wallClockToInstant } from "@hackos/shared/event-time";
import { availabilityWithin, MAX_INTERVAL_MS } from "@hackos/shared/help-desk";
import { eventDayKey, getEventTimeZone } from "./event-time";
import { type AvailabilityInterval, dayLabel } from "./help-desk";

export const HOUR = 3_600_000;
/** A picked time lands on the quarter hour. */
export const STEP = HOUR / 4;
export const TURN = 24 * HOUR;
/** The dial is open on top, between 0:00 and 24:00: a day has two ends, and each has its place. */
export const SWEEP = 336;
/** A whole lap of the finger, the opening included. */
export const LAP = (TURN * 360) / SWEEP;
/** From an end of the day to the middle of the opening. */
export const MARGIN = (LAP - TURN) / 2;
/** Hours of the day where the light of the dial changes, and a working day begins. */
export const DAWN = 8 * HOUR;
export const DUSK = 22 * HOUR;
const SHORTEST = HOUR;
const OFFERED = 2 * HOUR;
/** Closer than this, the round ends of two stretches overlap. */
const APART = HOUR;
/** The API takes 30 for the whole event. */
const MOST_A_DAY = 4;
const USUAL_END = 20 * HOUR;
/** How far past a stop a finger still pulls an edge, so the stop is felt. */
const GIVE = 0.4 * HOUR;

export interface Stretch {
  start: number;
  end: number;
}
export type Edge = "start" | "end";

/** H62: a day of the event, from its midnight to the next. */
export interface DialDay {
  key: string;
  label: string;
  turn: number;
  next: number;
  /** What the event leaves of the day: hacking starts during the first one. */
  floor: number;
  ceiling: number;
  stretches: Stretch[];
}

export function isAllDay(
  { turn, floor, ceiling, next }: DialDay,
  { start, end }: Stretch,
): boolean {
  "worklet";
  return (
    start === turn && end === ceiling && floor === turn && ceiling >= Math.min(next, turn + TURN)
  );
}

/** The event's days, or those of the stated hours when it has no dates. */
export function dialDays(
  intervals: AvailabilityInterval[],
  window: AvailabilityInterval | null,
  language: string,
  zone: string = getEventTimeZone(),
): DialDay[] {
  const opens = window ? Date.parse(window.startsAt) : Number.NEGATIVE_INFINITY;
  const closes = window
    ? Date.parse(endOfEventDay(window.endsAt, zone) ?? window.endsAt)
    : Number.POSITIVE_INFINITY;
  const stated = availabilityWithin(intervals, window, zone).map(({ startsAt, endsAt }) => ({
    start: Date.parse(startsAt),
    end: Date.parse(endsAt),
  }));

  const days = new Map<string, DialDay>();
  for (const { start, end } of window ? [{ start: opens, end: closes }] : stated) {
    for (let at = start; at < end; ) {
      const key = eventDayKey(at, zone);
      const turn = Date.parse(wallClockToInstant(`${key}T00:00`, zone) ?? "");
      const next = Date.parse(endOfEventDay(new Date(at).toISOString(), zone) ?? "");
      const floor = Math.max(turn, opens);
      // The API takes 24 hours at most, and the day the clocks go back has 25.
      const ceiling = Math.min(next, closes, turn + TURN);
      const day: DialDay = {
        key,
        label: dayLabel(new Date(turn).toISOString(), language),
        turn,
        next,
        floor,
        ceiling,
        stretches: [],
      };
      const stretches = stated.map((item) => ({
        start: Math.max(item.start, floor),
        end: Math.min(item.end, ceiling),
      }));
      days.set(key, settled({ ...day, stretches }));
      at = next;
    }
  }
  return [...days.values()].sort((a, b) => a.turn - b.turn);
}

/** What the days state together; a night is one interval, up to the 24 hours the API takes. */
export function dialIntervals(days: DialDay[]): AvailabilityInterval[] {
  const plan: Stretch[] = [];
  for (const { start, end } of days.flatMap((day) => day.stretches)) {
    const last = plan.at(-1);
    if (last && start <= last.end && end - last.start <= MAX_INTERVAL_MS) last.end = end;
    else plan.push({ start, end });
  }
  return plan.map(({ start, end }) => ({
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(end).toISOString(),
  }));
}

function within(value: number, low: number, high: number): number {
  "worklet";
  return Math.max(low, Math.min(high, value));
}

function resisted(value: number, low: number, high: number): number {
  "worklet";
  const stop = within(value, low, high);
  const past = Math.abs(value - stop);
  return stop + (Math.sign(value - stop) * past * GIVE) / (past + GIVE);
}

/** Where a stretch can be: its day, up to the stretches beside it. */
export function roomFor({ stretches, floor, ceiling }: DialDay, index: number): [number, number] {
  "worklet";
  return [stretches[index - 1]?.end ?? floor, stretches[index + 1]?.start ?? ceiling];
}

export interface Held {
  index: number;
  part: Edge | "whole";
}

export interface Followed {
  /** Under the finger, for drawing. */
  drawn: Stretch;
  /** On the quarter hour, for keeping. */
  landed: Stretch;
  stopped: boolean;
}

/**
 * Where a stretch is once the held part is wanted at a moment. An edge that comes within an hour of
 * the other takes it along.
 */
export function follow(
  [low, high]: [number, number],
  part: Held["part"],
  wanted: number,
  { start, end }: Stretch,
): Followed {
  "worklet";
  const length = end - start;
  const least = part === "end" ? low + SHORTEST : low;
  const most = part === "end" ? high : high - (part === "start" ? SHORTEST : length);
  const placed = (at: number): Stretch => {
    if (part === "whole") return { start: at, end: at + length };
    return part === "start"
      ? { start: at, end: Math.max(end, at + SHORTEST) }
      : { start: Math.min(start, at - SHORTEST), end: at };
  };
  const at = within(Math.round(wanted / STEP) * STEP, least, most);
  return {
    drawn: placed(resisted(wanted, least, most)),
    landed: placed(at),
    stopped: at === least || at === most,
  };
}

/** The finger can go on turning past a stop: a whole lap later it is where it was. */
export function lapped([low, high]: [number, number], wanted: number): number {
  "worklet";
  if (wanted > high + LAP) return wanted - LAP;
  return wanted < low - LAP ? wanted + LAP : wanted;
}

export function withStretch(day: DialDay, index: number, stretch: Stretch): DialDay {
  return { ...day, stretches: day.stretches.map((item, at) => (at === index ? stretch : item)) };
}

/** In order, and with stretches that touch made one. */
export function settled(day: DialDay): DialDay {
  const stretches: Stretch[] = [];
  for (const { start, end } of [...day.stretches].sort((a, b) => a.start - b.start)) {
    if (end <= start) continue;
    const last = stretches.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else stretches.push({ start, end });
  }
  return { ...day, stretches };
}

/** Another stretch in the free hours with the most daylight; none when there is no room left. */
export function withAnother(day: DialDay): { day: DialDay; index: number } | null {
  if (day.stretches.length >= MOST_A_DAY) return null;
  const lit = ({ start, end }: Stretch): Stretch => ({
    start: Math.max(start, day.turn + DAWN),
    end: Math.min(end, day.turn + DUSK),
  });
  const length = ({ start, end }: Stretch) => Math.max(0, end - start);
  const [free] = [day.floor, ...day.stretches.map(({ end }) => end)]
    .map((start, index) => ({ start, end: day.stretches[index]?.start ?? day.ceiling }))
    .filter((gap) => length(gap) >= SHORTEST + 2 * STEP)
    .sort((a, b) => length(lit(b)) - length(lit(a)) || length(b) - length(a));
  if (!free) return null;
  const room = length(lit(free)) >= OFFERED + 2 * APART ? lit(free) : free;
  const beside = Math.min(APART, Math.floor((length(room) - SHORTEST) / 2 / STEP) * STEP);
  const lasts = Math.min(OFFERED, length(room) - 2 * beside);
  const start =
    day.turn + Math.round((room.start + (length(room) - lasts) / 2 - day.turn) / STEP) * STEP;
  const added = { start, end: start + lasts };
  const stretches = [...day.stretches, added].sort((a, b) => a.start - b.start);
  return { day: { ...day, stretches }, index: stretches.indexOf(added) };
}

export function without(day: DialDay, index: number): DialDay {
  return { ...day, stretches: day.stretches.filter((_, at) => at !== index) };
}

/** What a day starts from: 8:00 to 20:00, cut to the event. */
export function usualHours(day: DialDay, window: AvailabilityInterval | null): Stretch {
  const closes = window ? Date.parse(window.endsAt) : Number.POSITIVE_INFINITY;
  const start = Math.max(day.floor, day.turn + DAWN);
  const end = Math.min(day.turn + USUAL_END, closes);
  if (end - start >= OFFERED) return { start, end };
  // The event ends first thing, or hacking starts in the evening.
  if (closes < start + OFFERED)
    return { start: Math.max(day.floor, closes - OFFERED), end: closes };
  return { start, end: Math.min(day.ceiling, start + 2 * OFFERED) };
}

/** What a finger on the clock takes: the nearest edge in reach, or the stretch it is on. */
export function heldAt(stretches: Stretch[], at: number, reach: number): Held | null {
  "worklet";
  let held: Held | null = null;
  let nearest = reach;
  for (let index = 0; index < stretches.length; index++) {
    const { start, end } = stretches[index];
    if (!held && at > start && at < end) held = { index, part: "whole" };
    for (const part of ["start", "end"] as const) {
      const away = Math.abs(at - stretches[index][part]);
      if (away <= nearest) {
        nearest = away;
        held = { index, part };
      }
    }
  }
  return held;
}
