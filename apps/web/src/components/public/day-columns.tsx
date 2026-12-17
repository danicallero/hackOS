"use client";

// The hour grid of the public week view, shared with the staff calendar (H47, H70).

import { useCallback, useEffect, useRef } from "react";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const HOUR_HEIGHT = 96;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const HALF_HOURS = Array.from({ length: 48 }, (_, half) => half);

/** Block chrome shared by both calendars; a short block gives up its padding. */
export const timeBlockClass = (height: number) =>
  cn(
    "absolute z-[5] flex flex-col items-start justify-start overflow-hidden rounded-sm border border-l-[3px] px-2 text-left",
    height < 42 ? "py-0.5" : height < 60 ? "py-1" : "py-2",
  );

/** The line or lines a block of this height has room for under its title. */
export const timeBlockTitleClass = (height: number) =>
  cn("block min-w-0 truncate font-semibold", height < 60 ? "text-xs leading-4" : "text-sm");

/** One scrolling viewport: days side by side under sticky headings, hours running down. */
export function DayColumns({
  days,
  today,
  nowHour,
  nowLabel,
  nowIso,
  renderHeader,
  renderColumn,
  columnProps,
  scrollerRef,
  scrollHour,
  scrollKey,
  above,
  className,
  gridClassName,
}: {
  days: string[];
  today: string;
  nowHour: number;
  /** The clock at the current-time marker; omit where no shown day is today. */
  nowLabel?: string;
  nowIso?: string;
  renderHeader: (day: string, index: number) => React.ReactNode;
  renderColumn: (day: string, index: number) => React.ReactNode;
  columnProps?: (day: string, index: number) => React.ComponentPropsWithRef<"div">;
  scrollerRef?: React.RefObject<HTMLDivElement | null>;
  /** The hour the viewport opens at, applied again whenever `scrollKey` changes. */
  scrollHour?: number;
  scrollKey?: string;
  /** Rendered inside the viewport, above the grid. */
  above?: React.ReactNode;
  className?: string;
  gridClassName?: string;
}) {
  const { t } = useLocale();
  const own = useRef<HTMLDivElement>(null);
  const scroller = scrollerRef ?? own;
  const height = 24 * HOUR_HEIGHT;
  const showNow = nowLabel !== undefined && days.includes(today);
  const mounted = days.length > 0;

  const open = useCallback(
    (hour: number) => {
      if (scroller.current) scroller.current.scrollTop = hour * HOUR_HEIGHT;
    },
    [scroller],
  );
  useEffect(() => {
    if (scrollKey !== undefined && scrollHour !== undefined) open(scrollHour);
  }, [scrollKey, scrollHour, open]);

  useEffect(() => {
    const element = scroller.current;
    if (!element || !mounted) return;
    const resize = () => {
      element.style.height = `${Math.max(320, window.innerHeight - element.getBoundingClientRect().top - 16)}px`;
    };
    resize();
    const observer = new ResizeObserver(resize);
    if (element.parentElement) observer.observe(element.parentElement);
    window.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [mounted, scroller]);

  return (
    <div
      ref={scroller}
      className={cn(
        "h-[calc(100dvh-19rem)] min-h-96 overflow-auto rounded-surface border bg-background",
        className,
      )}
    >
      {above}
      <div
        className={cn("grid", gridClassName)}
        style={{
          gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(10rem, 1fr))`,
          minWidth: 56 + days.length * 220,
        }}
      >
        <div className="sticky top-0 left-0 z-30 border-r border-b bg-background" />
        {days.map((day, index) => (
          <div key={`header-${day}`} className="sticky top-0 z-20 border-r border-b bg-background">
            {renderHeader(day, index)}
          </div>
        ))}
        <div className="sticky left-0 z-10 border-r bg-background" style={{ height }}>
          {HOURS.map((hour) => (
            <span
              key={hour}
              className="absolute right-2 text-xs text-muted-foreground tabular-nums"
              style={{ top: hour * HOUR_HEIGHT + 4 }}
            >
              {String(hour).padStart(2, "0")}:00
            </span>
          ))}
          {showNow && (
            <time
              role="img"
              dateTime={nowIso}
              aria-label={`${t("currentTime")}: ${nowLabel}`}
              className="pointer-events-none absolute right-1 z-30 -translate-y-1/2 rounded-full bg-destructive px-1 py-0.5 text-xs font-semibold leading-none text-destructive-foreground tabular-nums"
              style={{ top: nowHour * HOUR_HEIGHT }}
            >
              {nowLabel}
            </time>
          )}
        </div>
        {days.map((day, index) => {
          const props = columnProps?.(day, index);
          return (
            <div
              key={day}
              {...props}
              className={cn("relative border-r", props?.className)}
              style={{ height }}
            >
              {HALF_HOURS.map((half) => (
                <div
                  key={half}
                  className={cn(
                    "pointer-events-none absolute inset-x-0 border-t",
                    half % 2 ? "border-border/30" : "border-border/70",
                  )}
                  style={{ top: (half * HOUR_HEIGHT) / 2 }}
                />
              ))}
              {renderColumn(day, index)}
              {showNow && (
                <div
                  aria-hidden="true"
                  data-calendar-now={day === today ? "" : undefined}
                  className={cn(
                    "pointer-events-none absolute inset-x-0 z-[6] border-t",
                    day === today ? "border-t-2 border-destructive" : "border-destructive/20",
                  )}
                  style={{ top: nowHour * HOUR_HEIGHT }}
                >
                  {day === today && (
                    <span className="absolute -top-1.5 -left-1 size-2.5 rounded-full bg-destructive" />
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

/** A day's heading in the week view, dotted when it is today. */
export function DayHeading({ label, isToday }: { label: string; isToday: boolean }) {
  const { t } = useLocale();
  return (
    <div className="flex h-11 items-center justify-center gap-2 text-sm font-medium capitalize">
      <span>{label}</span>
      {isToday && (
        <span className="size-2 rounded-full bg-primary" role="img" aria-label={t("today")} />
      )}
    </div>
  );
}
