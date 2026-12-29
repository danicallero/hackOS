"use client";
import { instantToWallClock, wallClockToInstant } from "@hackos/shared/event-time";
import { MAX_INTERVAL_MS } from "@hackos/shared/help-desk";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useRef, useState } from "react";
import { PlainButton } from "@/components/common/plain-button";
import { TimeGridRows, timeAxis } from "@/components/common/time-grid";
import {
  DAY_MINUTES,
  daysFrom,
  eventDay,
  minuteOfDay,
  nextDayOf,
} from "@/components/help-desk/schedule";
import { useDayLabel, useIntervalLabel } from "@/components/help-desk/schedule-view";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { usePickUp } from "@/hooks/use-pick-up";
import { useEventTimeZone } from "@/lib/event-time";
import type { AvailabilityInterval } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { dragged, minuteAt, piecesOf, SNAP_MINUTES, type Span } from "@/lib/timeline-geometry";
import { cn } from "@/lib/utils";

const EDGE_PX = 8;
const TOUCH_EDGE_PX = 16;
const FULL_DAY = timeAxis([{ from: 0, to: DAY_MINUTES }], 60, "horizontal");

type DragMode = "create" | "move" | "start" | "end";
interface Drag {
  mode: DragMode;
  interval?: AvailabilityInterval;
  anchor: number;
  at: number;
}

const dayNumber = (day: string) =>
  Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / 86_400_000;
const clock = (minute: number) =>
  `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** Over the track, not inside its stretch: a short stretch has no room for its hours. */
function DragHours({ piece, children }: { piece: Span; children: React.ReactNode }) {
  const middle = ((piece.start + piece.end) / 2 / DAY_MINUTES) * 100;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 z-raised flex -translate-x-1/2 items-center type-label tabular-nums whitespace-nowrap"
      style={{ left: `clamp(3.5rem, ${middle}%, calc(100% - 3.5rem))` }}
    >
      {children}
    </span>
  );
}

/** H62: the Add availability button is the keyboard route. */
export function AvailabilityTimeline({
  intervals,
  label,
  days = [],
  notBefore,
  fixedDays = false,
  maxDurationMs = MAX_INTERVAL_MS,
  disabled,
  readOnly = false,
  onCreate,
  onChange,
  onAddDay,
  onEdit,
}: {
  intervals: AvailabilityInterval[];
  label?: string;
  days?: string[];
  /** Personal availability stays within the hacking days; opening hours may extend them. */
  fixedDays?: boolean;
  /** null allows opening windows of any duration. */
  maxDurationMs?: number | null;
  /** Instant before which nothing can be marked (the start of hacking). */
  notBefore?: string | null;
  disabled?: boolean;
  readOnly?: boolean;
  onCreate?: (interval: AvailabilityInterval) => void;
  onChange?: (interval: AvailabilityInterval, next: AvailabilityInterval) => void;
  onAddDay?: (day: string) => void;
  onEdit?: (interval: AvailabilityInterval) => void;
}) {
  const { t } = useLocale();
  const zone = useEventTimeZone();
  const dayLabel = useDayLabel();
  const intervalLabel = useIntervalLabel();
  const interactive = !readOnly && !disabled;
  const tracks = useRef<(HTMLDivElement | null)[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const pickUp = usePickUp(drag !== null, () => setDrag(null));
  const nowIso = new Date().toISOString();

  const wall = (iso: string) => instantToWallClock(iso, zone);
  const spanDays = [
    ...days,
    ...intervals.flatMap((iv) => [
      wall(iv.startsAt).slice(0, 10),
      wall(new Date(Date.parse(iv.endsAt) - 1).toISOString()).slice(0, 10),
    ]),
  ].filter(Boolean);
  if (spanDays.length === 0) return null;
  const sorted = [...spanDays].sort((a, b) => a.localeCompare(b));
  const first =
    fixedDays && days.length ? [...days].sort((a, b) => a.localeCompare(b))[0] : sorted[0];
  const lastDay = sorted[sorted.length - 1];
  const rowDays =
    fixedDays && days.length
      ? [...new Set(days)].sort((a, b) => a.localeCompare(b))
      : daysFrom(first, lastDay);
  const total = rowDays.length * DAY_MINUTES;

  const minutesOf = (iso: string) => {
    const w = wall(iso);
    return (
      (dayNumber(w.slice(0, 10)) - dayNumber(first)) * DAY_MINUTES +
      Number(w.slice(11, 13)) * 60 +
      Number(w.slice(14, 16))
    );
  };
  const instantAt = (abs: number) => {
    const row = Math.floor(abs / DAY_MINUTES);
    let day = first;
    for (let i = 0; i < row; i++) day = nextDayOf(day);
    const minute = abs - row * DAY_MINUTES;
    return wallClockToInstant(`${day}T${clock(minute)}`, zone) ?? new Date(0).toISOString();
  };
  const spanOf = (iv: AvailabilityInterval): Span => ({
    start: minutesOf(iv.startsAt),
    end: minutesOf(iv.endsAt),
  });
  const lo = notBefore ? Math.max(0, minutesOf(notBefore)) : 0;
  const labelOf = (iv: AvailabilityInterval) => {
    const days =
      dayNumber(wall(iv.endsAt).slice(0, 10)) - dayNumber(wall(iv.startsAt).slice(0, 10));
    return `${intervalLabel({ ...iv, nextDay: false })}${days > 0 ? ` (+${days})` : ""}`;
  };

  function locate(event: React.PointerEvent) {
    let row = 0;
    let best = Number.POSITIVE_INFINITY;
    tracks.current.forEach((track, index) => {
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const distance =
        event.clientY < rect.top
          ? rect.top - event.clientY
          : Math.max(0, event.clientY - rect.bottom);
      if (distance < best) {
        best = distance;
        row = index;
      }
    });
    const rect = (tracks.current[row] as HTMLDivElement).getBoundingClientRect();
    return { row, abs: row * DAY_MINUTES + minuteAt(event.clientX, rect.left, rect.width) };
  }

  function begin(event: React.PointerEvent, mode: DragMode, interval?: AvailabilityInterval) {
    const { abs, row } = locate(event);
    const surface = event.currentTarget.closest("fieldset");
    const { pointerId } = event;
    pickUp.press(
      event,
      () => {
        surface?.setPointerCapture?.(pointerId);
        setDrag({ mode, interval, anchor: abs, at: abs });
      },
      () => (interval ? onEdit?.(interval) : onAddDay?.(rowDays[row])),
    );
  }

  /** H62: 24 actual hours, DST included. */
  function preview(current: Drag): Span {
    const span =
      current.mode === "create"
        ? {
            start: Math.max(Math.min(current.anchor, current.at), lo),
            end: Math.max(current.anchor, current.at),
          }
        : dragged(
            current.mode,
            spanOf(current.interval as AvailabilityInterval),
            current.at - current.anchor,
            lo,
            total,
          );
    const start = Date.parse(instantAt(span.start));
    const end = Date.parse(instantAt(span.end));
    if (maxDurationMs === null || end - start <= maxDurationMs) return span;
    const keepEnd =
      current.mode === "start" || (current.mode === "create" && current.at < current.anchor);
    return keepEnd
      ? { start: minutesOf(new Date(end - maxDurationMs).toISOString()), end: span.end }
      : { start: span.start, end: minutesOf(new Date(start + maxDurationMs).toISOString()) };
  }

  function finish(event: React.PointerEvent) {
    if (pickUp.release()) return;
    if (!drag) return;
    (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
    const done = drag;
    setDrag(null);
    if (done.mode === "create") {
      const { start, end } = preview(done);
      if (end - start >= SNAP_MINUTES) {
        onCreate?.({ startsAt: instantAt(start), endsAt: instantAt(end) });
      } else if (done.anchor === done.at) {
        onAddDay?.(rowDays[Math.min(rowDays.length - 1, Math.floor(done.anchor / DAY_MINUTES))]);
      }
      return;
    }
    const interval = done.interval as AvailabilityInterval;
    const span = spanOf(interval);
    const next = preview(done);
    if (next.start === span.start && next.end === span.end) {
      onEdit?.(interval);
      return;
    }
    onChange?.(interval, {
      startsAt: next.start === span.start ? interval.startsAt : instantAt(next.start),
      endsAt: next.end === span.end ? interval.endsAt : instantAt(next.end),
    });
  }

  /** What each day has of every stretch, so a night reads on both of its days. */
  const hoursOn = (row: number) =>
    intervals
      .flatMap((iv) => piecesOf(spanOf(iv), rowDays.length))
      .filter((piece) => piece.row === row)
      .sort((a, b) => a.start - b.start)
      .map(({ start, end }) =>
        end - start === DAY_MINUTES
          ? t("helpDeskAllDay")
          : intervalLabel({
              startsAt: instantAt(row * DAY_MINUTES + start),
              endsAt: instantAt(row * DAY_MINUTES + end),
              nextDay: false,
            }),
      );
  const canAddDay = !readOnly && Boolean(onAddDay);

  const shown = intervals.map((iv) => {
    const span = spanOf(iv);
    if (drag && drag.interval === iv && drag.mode !== "create") {
      return { iv, span: preview(drag), live: true };
    }
    return { iv, span, live: false };
  });
  const held = drag ? preview(drag) : null;
  const creating = drag?.mode === "create" ? held : null;
  const liveText = (span: Span) => {
    const days = Math.floor(span.end / DAY_MINUTES) - Math.floor(span.start / DAY_MINUTES);
    return `${clock(span.start % DAY_MINUTES)}–${clock(span.end % DAY_MINUTES)}${days > 0 ? ` (+${days})` : ""}`;
  };

  return (
    <TooltipProvider delayDuration={150}>
      <fieldset
        ref={pickUp.surface}
        aria-label={label ?? t("helpDeskPlanTitle")}
        className={cn(
          "divide-y divide-border border-y border-border min-w-0 select-none p-0 [&>[data-time-grid]]:border-0",
          disabled && !readOnly && "opacity-60",
        )}
        onPointerDown={(event) => {
          if (!interactive || event.button !== 0) return;
          if (
            (event.target as HTMLElement).closest("[data-track]") &&
            !(event.target as HTMLElement).closest("button")
          ) {
            begin(event, "create");
          }
        }}
        onPointerMove={(event) => {
          pickUp.move(event);
          if (drag) setDrag({ ...drag, at: locate(event).abs });
        }}
        onPointerUp={finish}
        onPointerCancel={() => {
          pickUp.drop();
          setDrag(null);
        }}
      >
        <TimeGridRows
          resources={rowDays.map((day, row) => ({
            key: day,
            label: (
              <div
                className={cn(
                  "min-w-0 grow",
                  !canAddDay &&
                    "max-sm:flex max-sm:flex-wrap max-sm:items-baseline max-sm:justify-between max-sm:gap-x-3",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="type-subheading tabular-nums">{dayLabel(day)}</h4>
                  {canAddDay ? (
                    <IconButton
                      variant="ghost"
                      disabled={disabled}
                      label={t("helpDeskAddIntervalOn", { day: dayLabel(day) })}
                      onClick={() => onAddDay?.(day)}
                    >
                      <PlusIcon aria-hidden="true" />
                    </IconButton>
                  ) : null}
                </div>
                <div className="type-meta tabular-nums">
                  {hoursOn(row).map((hours) => (
                    <p key={hours} className="whitespace-nowrap">
                      {hours}
                    </p>
                  ))}
                </div>
              </div>
            ),
          }))}
          axis={FULL_DAY}
          now={{ resource: eventDay(nowIso, zone), minute: minuteOfDay(nowIso, zone) }}
          className="border-0 divide-y-0"
          resourceProps={(_, row) => ({
            ref: (node: HTMLDivElement | null) => {
              tracks.current[row] = node;
            },
            "data-track": "",
            className: cn(interactive && "cursor-crosshair"),
          })}
          renderResource={({ key: day }, row) => {
            const hatched = Math.min(DAY_MINUTES, Math.max(0, lo - row * DAY_MINUTES));
            return (
              <>
                {hatched > 0 ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 bg-muted-foreground/10 [background-image:repeating-linear-gradient(135deg,transparent_0_5px,color-mix(in_oklab,var(--muted-foreground)_45%,transparent)_5px_6px)]"
                    style={{ width: `${(hatched / DAY_MINUTES) * 100}%` }}
                  />
                ) : null}
                {shown.flatMap(({ iv, span, live }) =>
                  piecesOf(span, rowDays.length)
                    .filter((piece) => piece.row === row)
                    .map((piece) => {
                      const key = `${iv.startsAt}-${row}`;
                      const style = {
                        left: `${(piece.start / DAY_MINUTES) * 100}%`,
                        width: `${((piece.end - piece.start) / DAY_MINUTES) * 100}%`,
                      };
                      const shape = cn(
                        !piece.fromPrev && "rounded-l-mark",
                        !piece.toNext && "rounded-r-mark",
                      );
                      const shared = cn(
                        "absolute inset-y-1",
                        live ? "bg-chart-1/50" : "bg-chart-1",
                        shape,
                      );
                      if (!interactive) {
                        return (
                          <span key={key} aria-hidden="true" className={shared} style={style} />
                        );
                      }
                      // The same tree while dragging, so the pressed element is never remounted.
                      return (
                        <Tooltip key={key} open={live ? false : undefined}>
                          <TooltipTrigger asChild>
                            <PlainButton
                              type="button"
                              aria-label={t("helpDeskEditInterval", {
                                interval: `${dayLabel(day)} ${labelOf(iv)}`,
                              })}
                              className={cn(
                                shared,
                                !live && "hover:bg-chart-1/80",
                                "focus-inset cursor-grab touch-manipulation [-webkit-touch-callout:none]",
                                live && "cursor-grabbing",
                              )}
                              style={style}
                              onPointerDown={(event) => {
                                if (event.button !== 0) return;
                                event.stopPropagation();
                                const box = event.currentTarget.getBoundingClientRect();
                                const x = event.clientX - box.left;
                                const edge =
                                  event.pointerType === "touch" ? TOUCH_EDGE_PX : EDGE_PX;
                                const wide = box.width >= edge * 3.5;
                                const mode: DragMode =
                                  wide && !piece.fromPrev && x <= edge
                                    ? "start"
                                    : wide && !piece.toNext && x >= box.width - edge
                                      ? "end"
                                      : "move";
                                begin(event, mode, iv);
                              }}
                              onClick={(event) => {
                                // detail 0 is keyboard activation; pointer presses resolve on release.
                                if (event.detail === 0) onEdit?.(iv);
                              }}
                            >
                              {!live && !piece.fromPrev ? (
                                <span
                                  aria-hidden="true"
                                  className="bg-background/60 absolute inset-y-1.5 left-1 w-0.5 cursor-ew-resize rounded-full"
                                />
                              ) : null}
                              {!live && !piece.toNext ? (
                                <span
                                  aria-hidden="true"
                                  className="bg-background/60 absolute inset-y-1.5 right-1 w-0.5 cursor-ew-resize rounded-full"
                                />
                              ) : null}
                            </PlainButton>
                          </TooltipTrigger>
                          <TooltipContent side="top" sideOffset={6}>
                            {labelOf(iv)}
                          </TooltipContent>
                        </Tooltip>
                      );
                    }),
                )}
                {creating
                  ? piecesOf(creating, rowDays.length)
                      .filter((piece) => piece.row === row)
                      .map((piece) => (
                        <span
                          key="new"
                          aria-hidden="true"
                          className="bg-chart-1/50 pointer-events-none absolute inset-y-1 rounded-mark"
                          style={{
                            left: `${(piece.start / DAY_MINUTES) * 100}%`,
                            width: `${((piece.end - piece.start) / DAY_MINUTES) * 100}%`,
                          }}
                        />
                      ))
                  : null}
                {held
                  ? piecesOf(held, rowDays.length)
                      .filter((piece) => piece.row === row && !piece.fromPrev)
                      .map((piece) => (
                        <DragHours key="hours" piece={piece}>
                          {liveText(held)}
                        </DragHours>
                      ))
                  : null}
              </>
            );
          }}
        />
      </fieldset>
    </TooltipProvider>
  );
}
