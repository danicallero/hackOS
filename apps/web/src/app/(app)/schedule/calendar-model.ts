import { instantToWallClock, wallClockToInstant } from "@hackos/shared/event-time";
import type { PublicScheduleItem } from "@/lib/logistics";
import { DAY_MINUTES, piecesOf, type Span } from "@/lib/timeline-geometry";

const DAY_MS = 86_400_000;
export const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
export const dayAt = (day: string, offset: number) =>
  new Date((dayNumber(day) + offset) * DAY_MS).toISOString().slice(0, 10);

export function minutesFrom(iso: string, first: string, zone: string): number {
  const wall = instantToWallClock(iso, zone);
  return (
    (dayNumber(wall.slice(0, 10)) - dayNumber(first)) * DAY_MINUTES +
    Number(wall.slice(11, 13)) * 60 +
    Number(wall.slice(14, 16))
  );
}

export function instantAt(minute: number, first: string, zone: string): string | null {
  const row = Math.floor(minute / DAY_MINUTES);
  const within = minute - row * DAY_MINUTES;
  const hour = String(Math.floor(within / 60)).padStart(2, "0");
  const minutes = String(within % 60).padStart(2, "0");
  const wall = `${dayAt(first, row)}T${hour}:${minutes}`;
  const instant = wallClockToInstant(wall, zone);
  return instant && instantToWallClock(instant, zone).slice(0, 16) === wall ? instant : null;
}

export interface CalendarPiece {
  item: PublicScheduleItem;
  span: Span;
  start: number;
  end: number;
  lane: number;
}

/** Assign each overlapping piece a separate lane on each day. */
export function calendarLanes(
  items: PublicScheduleItem[],
  first: string,
  days: number,
  zone: string,
): CalendarPiece[][] {
  const rows: CalendarPiece[][] = Array.from({ length: days }, () => []);
  for (const item of items) {
    const span = {
      start: minutesFrom(item.startsAt, first, zone),
      end: minutesFrom(item.endsAt, first, zone),
    };
    for (const piece of piecesOf(span, days)) {
      rows[piece.row].push({ item, span, start: piece.start, end: piece.end, lane: 0 });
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
