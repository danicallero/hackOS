import { instantToWallClock, wallClockToInstant } from "@hackos/shared/event-time";
import {
  DAY_MINUTES,
  type DragMode,
  piecesOf,
  SNAP_MINUTES,
  type Span,
} from "@/lib/timeline-geometry";
import type { PublicEvent } from "@/lib/types";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

export type Range = { startsAt: string; endsAt: string };
export type EditMode = Exclude<DragMode, "create">;

export const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
export const dayAt = (day: string, offset: number) =>
  new Date((dayNumber(day) + offset) * DAY_MS).toISOString().slice(0, 10);

const minuteOfDay = (wall: string) => Number(wall.slice(11, 13)) * 60 + Number(wall.slice(14, 16));
const durationMs = (range: Range) => Date.parse(range.endsAt) - Date.parse(range.startsAt);

/** `start` and `end` are wall-clock minutes from the midnight that opens `day`. */
function wallSpan(range: Range, zone: string) {
  const from = instantToWallClock(range.startsAt, zone);
  const to = instantToWallClock(range.endsAt, zone);
  const day = from.slice(0, 10);
  const start = minuteOfDay(from);
  let end = (dayNumber(to.slice(0, 10)) - dayNumber(day)) * DAY_MINUTES + minuteOfDay(to);
  // The repeated autumn hour can put the wall-clock end before the wall-clock start.
  if (end <= start) end = start + Math.max(1, Math.round(durationMs(range) / MINUTE_MS));
  return { day, start, end };
}

const coveredDays = (range: Range, zone: string) => {
  const span = wallSpan(range, zone);
  return Array.from({ length: Math.ceil(span.end / DAY_MINUTES) }, (_, i) => dayAt(span.day, i));
};

export function eventDays(
  event: Pick<PublicEvent, "eventStartsAt" | "eventEndsAt"> | null,
  zone: string,
): string[] {
  const startsAt = event?.eventStartsAt ?? event?.eventEndsAt;
  if (!startsAt) return [];
  return coveredDays({ startsAt, endsAt: event?.eventEndsAt ?? startsAt }, zone);
}

export function calendarDays(
  items: Range[],
  extraDays: string[],
  pickedDay: string,
  zone: string,
): string[] {
  // A date input reports years such as 0002 while the year is still being typed.
  const picked = /^\d{4}-\d{2}-\d{2}$/.test(pickedDay) && pickedDay >= "2000" ? [pickedDay] : [];
  const days = [...items.flatMap((item) => coveredDays(item, zone)), ...extraDays, ...picked];
  return [...new Set(days)].sort((a, b) => (a < b ? -1 : 1));
}

/** Minutes on the calendar's axis, where each row in `days` is one day long. */
export function rowSpan(item: Range, days: string[], zone: string): Span {
  const span = wallSpan(item, zone);
  const base = days.indexOf(span.day) * DAY_MINUTES;
  return { start: base + span.start, end: base + span.end };
}

export function instantAt(
  minute: number,
  days: string[],
  zone: string,
  edge: "start" | "end" = "start",
): string | null {
  const row =
    edge === "end" ? Math.ceil(minute / DAY_MINUTES) - 1 : Math.floor(minute / DAY_MINUTES);
  const day = days[row];
  if (!day) return null;
  const within = minute - row * DAY_MINUTES;
  const date = within === DAY_MINUTES ? dayAt(day, 1) : day;
  const hour = String(Math.floor(within / 60) % 24).padStart(2, "0");
  const minutes = String(within % 60).padStart(2, "0");
  const wall = `${date}T${hour}:${minutes}`;
  const instant = wallClockToInstant(wall, zone);
  return instant && instantToWallClock(instant, zone).slice(0, 16) === wall ? instant : null;
}

const validRange = (startsAt: string | null, endsAt: string | null): Range | null =>
  startsAt && endsAt && Date.parse(endsAt) > Date.parse(startsAt) ? { startsAt, endsAt } : null;

export const createdRange = (span: Span, days: string[], zone: string) =>
  validRange(instantAt(span.start, days, zone), instantAt(span.end, days, zone, "end"));

/** The range a pointer drag to `next` asks for, or null when that wall time does not exist. */
export function draggedRange(
  item: Range,
  mode: EditMode,
  next: Span,
  days: string[],
  zone: string,
): Range | null {
  if (mode === "end") return validRange(item.startsAt, instantAt(next.end, days, zone, "end"));
  const startsAt = instantAt(next.start, days, zone);
  if (mode === "start") return validRange(startsAt, item.endsAt);
  return validRange(
    startsAt,
    startsAt && new Date(Date.parse(startsAt) + durationMs(item)).toISOString(),
  );
}

/** A keyboard step in real minutes, so it can cross a daylight-saving gap. */
export function nudgedRange(item: Range, mode: EditMode, minutes: number): Range {
  const start = Date.parse(item.startsAt);
  const end = Date.parse(item.endsAt);
  const step = minutes * MINUTE_MS;
  const shortest = Math.min(SNAP_MINUTES * MINUTE_MS, end - start);
  const from =
    mode === "end"
      ? start
      : mode === "start"
        ? Math.min(start + step, end - shortest)
        : start + step;
  const to =
    mode === "start" ? end : mode === "end" ? Math.max(end + step, start + shortest) : end + step;
  return { startsAt: new Date(from).toISOString(), endsAt: new Date(to).toISOString() };
}

/** Where a piece is drawn: never too narrow to see or press, never past midnight. */
export function visualPiece(start: number, end: number): Span {
  const length = Math.max(end - start, SNAP_MINUTES);
  const from = Math.min(start, DAY_MINUTES - length);
  return { start: from, end: from + length };
}

export type CalendarItemRange = Range & { id: number };

export interface CalendarPiece<T extends CalendarItemRange> {
  item: T;
  span: Span;
  start: number;
  end: number;
  lane: number;
}

export function calendarLanes<T extends CalendarItemRange>(
  items: T[],
  days: string[],
  zone: string,
): CalendarPiece<T>[][] {
  const rows: CalendarPiece<T>[][] = days.map(() => []);
  for (const item of items) {
    const span = rowSpan(item, days, zone);
    for (const piece of piecesOf(span, days.length)) {
      rows[piece.row].push({ item, span, ...visualPiece(piece.start, piece.end), lane: 0 });
    }
  }
  for (const pieces of rows) {
    pieces.sort((a, b) => a.start - b.start || a.end - b.end || a.item.id - b.item.id);
    const ends: number[] = [];
    for (const piece of pieces) {
      let lane = ends.findIndex((end) => end <= piece.start);
      if (lane < 0) lane = ends.length;
      ends[lane] = piece.end;
      piece.lane = lane;
    }
  }
  return rows;
}

/** Lanes across each run of overlapping pieces, so a lone item spans the whole day column. */
export function clusterWidths<T extends CalendarItemRange>(
  pieces: CalendarPiece<T>[],
): ReadonlyMap<number, number> {
  const widths = new Map<number, number>();
  const cluster: CalendarPiece<T>[] = [];
  let end = -1;
  const close = () => {
    const lanes = Math.max(...cluster.map((piece) => piece.lane + 1));
    for (const piece of cluster) widths.set(piece.item.id, lanes);
    cluster.length = 0;
  };
  for (const piece of [...pieces].sort((a, b) => a.start - b.start)) {
    if (cluster.length > 0 && piece.start >= end) close();
    cluster.push(piece);
    end = Math.max(end, piece.end);
  }
  if (cluster.length > 0) close();
  return widths;
}
