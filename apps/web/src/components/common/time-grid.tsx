"use client";

// T7, H55; also the calendar of H47, H70, sponsor talks (H68) and help desk hours (H62).

import { useEffect, useRef } from "react";
import { Dot } from "@/components/common/dot";
import { surfaceVariants } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const DAY_MINUTES = 24 * 60;
export const GAP_SIZE = 28;
const LABEL_HEIGHT = 16;

interface TimeWindow {
  from: number;
  to: number;
}

interface TimeSpan {
  start: number;
  end: number;
}

interface TimeGap extends TimeWindow {
  offset: number;
}

export interface TimeAxis {
  size: number;
  windows: TimeWindow[];
  gaps: TimeGap[];
  /** Where a minute of the day falls; a minute inside a gap sits at the gap's start. */
  offset: (minute: number) => number;
  /** The minute under an offset; inside a gap, the gap's start. */
  minuteAt: (offset: number) => number;
  place: (start: number, end: number) => React.CSSProperties;
}

const clockLabel = (minute: number) =>
  `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** `minGap` keeps short gaps at full scale so the grid only folds real empty stretches. */
export function timeWindows(
  spans: TimeSpan[],
  {
    pad = 60,
    minGap = 180,
    fallback = { from: 8 * 60, to: 20 * 60 },
  }: { pad?: number; minGap?: number; fallback?: TimeWindow } = {},
): TimeWindow[] {
  const ranges = spans
    .filter((span) => span.end > span.start)
    .map((span) => ({
      from: Math.max(0, Math.floor((span.start - pad) / 60) * 60),
      to: Math.min(DAY_MINUTES, Math.ceil((span.end + pad) / 60) * 60),
    }))
    .sort((a, b) => a.from - b.from);
  if (ranges.length === 0) return [fallback];
  const merged: TimeWindow[] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range.from - last.to < minGap) last.to = Math.max(last.to, range.to);
    else merged.push({ ...range });
  }
  return merged;
}

export function timeAxis(
  windows: TimeWindow[],
  hourSize: number,
  orientation: "vertical" | "horizontal" = "vertical",
): TimeAxis {
  const parts: { from: number; to: number; offset: number; gap: boolean }[] = [];
  let offset = 0;
  windows.forEach((window, index) => {
    const previous = windows[index - 1];
    if (previous && window.from > previous.to) {
      parts.push({ from: previous.to, to: window.from, offset, gap: true });
      offset += GAP_SIZE;
    }
    parts.push({ from: window.from, to: window.to, offset, gap: false });
    offset += ((window.to - window.from) / 60) * hourSize;
  });
  const size = offset;
  const at = (minute: number) => {
    const part =
      parts.find((item) => minute >= item.from && minute < item.to) ??
      (minute < parts[0].from ? parts[0] : parts[parts.length - 1]);
    if (part.gap) return part.offset;
    const clamped = Math.min(part.to, Math.max(part.from, minute));
    return part.offset + ((clamped - part.from) / 60) * hourSize;
  };
  const minuteAt = (position: number) => {
    const part =
      parts.find(
        (item) =>
          position >= item.offset &&
          position < item.offset + (item.gap ? GAP_SIZE : ((item.to - item.from) / 60) * hourSize),
      ) ?? (position < 0 ? parts[0] : parts[parts.length - 1]);
    if (part.gap) return part.from;
    return Math.min(
      part.to,
      Math.max(part.from, part.from + ((position - part.offset) / hourSize) * 60),
    );
  };
  return {
    size,
    windows,
    gaps: parts.filter((part) => part.gap).map(({ from, to, offset }) => ({ from, to, offset })),
    offset: at,
    minuteAt,
    place: (start, end) => {
      const from = at(start);
      const length = Math.max(0, at(end) - from);
      return orientation === "vertical"
        ? { top: from, height: length }
        : { left: `${(from / size) * 100}%`, width: `${(length / size) * 100}%` };
    },
  };
}

interface TimeGridResource {
  key: string;
  label: React.ReactNode;
}

interface Shared {
  resources: TimeGridResource[];
  axis: TimeAxis;
  now?: { resource: string; minute: number; label?: string; iso?: string } | null;
  renderResource: (resource: TimeGridResource, index: number) => React.ReactNode;
  resourceProps?: (
    resource: TimeGridResource,
    index: number,
  ) => React.ComponentPropsWithRef<"div"> & Record<`data-${string}`, string | undefined>;
}

/** T7 */
export function TimeGrid({
  resources,
  axis,
  now,
  renderResource,
  resourceProps,
  renderHeader,
  scrollerRef,
  scrollTo,
  scrollKey,
  above,
  fill = false,
  whole = false,
  gridClassName,
}: Shared & {
  renderHeader?: (resource: TimeGridResource, index: number) => React.ReactNode;
  scrollerRef?: React.RefObject<HTMLDivElement | null>;
  /** The minute the viewport opens at, applied once per `scrollKey` and never again while it holds. */
  scrollTo?: number;
  scrollKey?: string;
  above?: React.ReactNode;
  /** The bottom edge is reached even when the hours alone would not need the room. */
  fill?: boolean;
  /** Every hour shows and the page scrolls: with content above, the window's leftover is too small. */
  whole?: boolean;
  gridClassName?: string;
}) {
  const { t } = useLocale();
  const own = useRef<HTMLDivElement>(null);
  const scroller = scrollerRef ?? own;
  const mounted = resources.length > 0;
  const hours = axis.windows.flatMap((window) =>
    Array.from({ length: (window.to - window.from) / 60 }, (_, i) => window.from + i * 60),
  );
  const halves = axis.windows.flatMap((window) =>
    Array.from({ length: (window.to - window.from) / 30 }, (_, i) => window.from + i * 30),
  );

  const nowLabel = now?.label && resources.some(({ key }) => key === now.resource) ? now : null;
  // The label of the current time is the more precise of the two where they would overlap.
  const underNow = (center: number) =>
    nowLabel !== null && Math.abs(axis.offset(nowLabel.minute) - center) < LABEL_HEIGHT;

  // An axis is rebuilt on every render; reading it through a ref keeps a refetch from moving a
  // viewport the person has scrolled.
  const latest = useRef({ axis, scrollTo });
  latest.current = { axis, scrollTo };
  useEffect(() => {
    const { axis: current, scrollTo: minute } = latest.current;
    if (scrollKey !== undefined && minute !== undefined && scroller.current)
      scroller.current.scrollTop = current.offset(minute);
  }, [scrollKey, scroller]);

  useEffect(() => {
    const element = scroller.current;
    if (!element || !mounted || whole) return;
    const resize = () => {
      const room = window.innerHeight - element.getBoundingClientRect().top - 16;
      // A hidden grid (the phone's day agenda) has no hours to stretch, so it keeps its content height.
      const shown = element.querySelector("[data-time-grid-body]")?.clientHeight !== 0;
      element.style.height = `${Math.max(320, fill && shown ? room : Math.min(room, element.scrollHeight + 2))}px`;
    };
    resize();
    const observer = new ResizeObserver(resize);
    if (element.parentElement) observer.observe(element.parentElement);
    window.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [mounted, scroller, fill, whole]);

  return (
    <div
      ref={scroller}
      data-time-grid=""
      className={cn(
        surfaceVariants({ padding: "none" }),
        "relative overflow-auto bg-background",
        !whole && "min-h-80",
      )}
    >
      {above}
      <div
        data-time-grid-body=""
        className={cn(
          "grid min-w-(--time-grid-min) [--time-grid-column:10rem] xl:min-w-0 xl:[--time-grid-column:0px]",
          gridClassName,
        )}
        style={
          {
            gridTemplateColumns: `3.5rem repeat(${resources.length}, minmax(var(--time-grid-column), 1fr))`,
            "--time-grid-min": `${56 + resources.length * 160}px`,
          } as React.CSSProperties
        }
      >
        <div className="sticky top-0 left-0 z-pinned border-r border-b bg-background" />
        {resources.map((resource, index) => (
          <div
            key={`header-${resource.key}`}
            className="sticky top-0 z-sticky border-r border-b bg-background"
          >
            {renderHeader ? (
              renderHeader(resource, index)
            ) : (
              <div className="flex h-11 items-center justify-center px-2 type-label">
                {resource.label}
              </div>
            )}
          </div>
        ))}
        <div
          className="sticky left-0 z-raised border-r bg-background"
          style={{ height: axis.size }}
        >
          {hours.map((minute) => (
            <span
              key={minute}
              className={cn(
                "absolute right-2 type-meta tabular-nums",
                underNow(axis.offset(minute) + 4 + LABEL_HEIGHT / 2) && "invisible",
              )}
              style={{ top: axis.offset(minute) + 4 }}
            >
              {clockLabel(minute)}
            </span>
          ))}
          {axis.gaps.map((gap) => (
            <span
              key={`gap-${gap.from}`}
              className={cn(
                "absolute inset-x-0 flex items-center justify-end pr-2 type-meta tabular-nums",
                underNow(gap.offset + GAP_SIZE / 2) && "invisible",
              )}
              style={{ top: gap.offset, height: GAP_SIZE }}
            >
              …
            </span>
          ))}
          {nowLabel && (
            <time
              role="img"
              dateTime={nowLabel.iso}
              aria-label={`${t("currentTime")}: ${nowLabel.label}`}
              className="pointer-events-none absolute right-1 z-pinned -translate-y-1/2 rounded-full bg-destructive px-1 py-0.5 text-xs font-semibold leading-none text-primary-foreground tabular-nums"
              style={{ top: axis.offset(nowLabel.minute) }}
            >
              {nowLabel.label}
            </time>
          )}
        </div>
        {resources.map((resource, index) => {
          const props = resourceProps?.(resource, index);
          return (
            <div
              key={resource.key}
              {...props}
              className={cn("relative border-r", props?.className)}
              style={{ height: axis.size }}
            >
              {halves.map((minute) => (
                <div
                  key={minute}
                  className={cn(
                    "pointer-events-none absolute inset-x-0 border-t",
                    minute % 60 ? "border-border/30" : "border-border/70",
                  )}
                  style={{ top: axis.offset(minute) }}
                />
              ))}
              {axis.gaps.map((gap) => (
                <div
                  key={`gap-${gap.from}`}
                  data-time-grid-gap=""
                  className="pointer-events-none absolute inset-x-0 flex items-center justify-center border-y border-dashed bg-muted/50 type-meta tabular-nums"
                  style={{ top: gap.offset, height: GAP_SIZE }}
                >
                  {index === 0 &&
                    t("timeGridFreeFromTo", { from: clockLabel(gap.from), to: clockLabel(gap.to) })}
                </div>
              ))}
              {renderResource(resource, index)}
              {now && resources.some((item) => item.key === now.resource) && (
                <div
                  aria-hidden="true"
                  data-calendar-now={resource.key === now.resource ? "" : undefined}
                  className={cn(
                    "pointer-events-none absolute inset-x-0 z-2 border-t",
                    resource.key === now.resource
                      ? "border-t-2 border-destructive"
                      : "border-destructive/20",
                  )}
                  style={{ top: axis.offset(now.minute) }}
                >
                  {resource.key === now.resource && (
                    <Dot tone="danger" className="absolute -top-1.5 -left-1 size-2.5" />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** H62 */
export function TimeGridRows({
  resources,
  axis,
  now,
  renderResource,
  resourceProps,
  className,
}: Shared & { className?: string }) {
  const ticks = axis.windows.flatMap((window) =>
    Array.from({ length: Math.floor((window.to - window.from) / 360) + 1 }, (_, i) =>
      Math.min(window.to, Math.ceil(window.from / 360) * 360 + i * 360),
    ).filter((minute) => minute >= window.from && minute <= window.to),
  );
  const unique = [...new Set(ticks)];
  return (
    <div data-time-grid="" className={cn("divide-y border-y", className)}>
      {resources.map((resource, index) => {
        const props = resourceProps?.(resource, index);
        return (
          <section
            key={resource.key}
            className="grid min-w-0 items-start gap-x-(--space-within-section) gap-y-1 py-3 sm:grid-cols-[9rem_minmax(0,1fr)]"
          >
            <div className="flex min-w-0 items-center justify-between gap-2 sm:min-h-10">
              {resource.label}
            </div>
            <div className="min-w-0 space-y-1">
              <div
                {...props}
                className={cn(
                  "bg-muted relative h-10 w-full min-w-0 overflow-hidden rounded-control",
                  props?.className,
                )}
              >
                {unique
                  .filter((minute) => minute % DAY_MINUTES !== 0)
                  .map((minute) => (
                    <span
                      key={minute}
                      aria-hidden="true"
                      className="bg-background pointer-events-none absolute inset-y-0 w-px"
                      style={{ left: `${(axis.offset(minute) / axis.size) * 100}%` }}
                    />
                  ))}
                {axis.gaps.map((gap) => (
                  <span
                    key={`gap-${gap.from}`}
                    aria-hidden="true"
                    data-time-grid-gap=""
                    className="bg-background/70 pointer-events-none absolute inset-y-0"
                    style={axis.place(gap.from, gap.to)}
                  />
                ))}
                {now?.resource === resource.key && (
                  <span
                    aria-hidden="true"
                    className="bg-foreground pointer-events-none absolute inset-y-0 z-raised w-px shadow-[0_0_0_1px_var(--background)]"
                    style={{ left: `${(axis.offset(now.minute) / axis.size) * 100}%` }}
                  />
                )}
                {renderResource(resource, index)}
              </div>
              {index === resources.length - 1 && (
                <div className="relative h-4 type-meta tabular-nums">
                  {unique.map((minute) => {
                    const left = (axis.offset(minute) / axis.size) * 100;
                    return (
                      <span
                        key={minute}
                        className="absolute top-0"
                        style={{
                          left: `${left}%`,
                          transform:
                            left === 0
                              ? undefined
                              : left === 100
                                ? "translateX(-100%)"
                                : "translateX(-50%)",
                        }}
                      >
                        {String(Math.floor(minute / 60)).padStart(2, "0")}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export const timeBlockClass = (height: number) =>
  cn(
    "absolute z-1 flex flex-col items-start justify-start overflow-hidden rounded-control border border-l-[3px] px-2 text-left",
    height < 42 ? "py-0.5" : height < 60 ? "py-1" : "py-2",
  );

export const timeBlockTitleClass = (height: number) =>
  cn("block min-w-0 truncate font-semibold", height < 60 ? "text-xs" : "text-sm");

export function DayHeading({ label, isToday }: { label: string; isToday: boolean }) {
  const { t } = useLocale();
  return (
    <div className="flex h-11 items-center justify-center gap-2 type-label capitalize">
      <span>{label}</span>
      {isToday && <Dot className="size-2" role="img" aria-label={t("today")} />}
    </div>
  );
}
