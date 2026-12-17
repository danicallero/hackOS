"use client";

import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { dayInstant } from "../help-desk/schedule";
import { type CalendarItemRange, type CalendarPiece, clusterWidths } from "./calendar-model";
import { scheduleDayLabel } from "./schedule-model";

/** An hour fits a block's three lines: time, name and detail or place. */
const HOUR_PX = 72;

type DayHours = { from: number; to: number };

export function hoursInUse(pieces: { start: number; end: number }[]): DayHours {
  const from = Math.floor(Math.min(...pieces.map((piece) => piece.start)) / 60);
  const to = Math.ceil(Math.max(...pieces.map((piece) => piece.end)) / 60);
  return { from: Math.max(0, from), to: Math.min(24, to) };
}

function placeInDay({ from }: DayHours, start: number, end: number): React.CSSProperties {
  return {
    top: ((start - from * 60) / 60) * HOUR_PX,
    height: ((end - start) / 60) * HOUR_PX - 2,
  };
}

/**
 * One day with its hours running down (H68). Pieces at the same time sit
 * side by side and a lone one takes the whole width, so concurrency is visible.
 */
export function CalendarDay<T extends CalendarItemRange>({
  day,
  hours,
  pieces,
  laneRem,
  renderPiece,
}: {
  day: string;
  hours: DayHours;
  pieces: CalendarPiece<T>[];
  /** Narrowest a lane gets before the day scrolls sideways. */
  laneRem: number;
  renderPiece: (piece: CalendarPiece<T>, style: React.CSSProperties) => React.ReactNode;
}) {
  const { language } = useLocale();
  const zone = useEventTimeZone();
  const { from, to } = hours;
  const lanes = Math.max(1, ...pieces.map((piece) => piece.lane + 1));
  const widths = clusterWidths(pieces);
  return (
    <section className="space-y-2">
      <h3 className="type-subheading">{scheduleDayLabel(dayInstant(day, zone), language, zone)}</h3>
      {/* Sideways scrolling also clips vertically: the padding holds the hour labels. */}
      <div className="overflow-x-auto py-3">
        <div
          className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2"
          style={{ minWidth: `${lanes * laneRem + 3}rem` }}
        >
          <div className="relative">
            {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((hour) => (
              <span
                key={hour}
                className="absolute right-0 -translate-y-1/2 text-[0.6875rem] text-muted-foreground tabular-nums"
                style={{ top: (hour - from) * HOUR_PX }}
              >
                {String(hour % 24).padStart(2, "0")}
              </span>
            ))}
          </div>
          <div
            data-calendar-track=""
            className="relative rounded-control bg-muted/60"
            style={{ height: (to - from) * HOUR_PX }}
          >
            {Array.from({ length: to - from - 1 }, (_, i) => i + 1).map((hour) => (
              <span
                key={hour}
                className="pointer-events-none absolute inset-x-0 h-px bg-border"
                style={{ top: hour * HOUR_PX }}
              />
            ))}
            {pieces.map((piece) => {
              const width = widths.get(piece.item.id) ?? 1;
              return renderPiece(piece, {
                ...placeInDay(hours, piece.start, piece.end),
                left: `calc(${(piece.lane / width) * 100}% + 2px)`,
                width: `calc(${100 / width}% - 4px)`,
              });
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
