"use client";

import { EmptyState } from "@/components/common/empty-state";
import {
  DAY_MINUTES,
  type DayInterval,
  dayInstant,
  eventDay,
  minuteOfDay,
  scheduleDays,
} from "@/components/help-desk/schedule";
import { Button } from "@/components/ui/button";
import { barTrack } from "@/components/ui/progress";
import { formatEventClock, formatEventDate } from "@/lib/datetime";
import { useEventTimeZone } from "@/lib/event-time";
import type { AvailabilityInterval } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const TICKS = [0, 6, 12, 18, 24];

export function useDayLabel() {
  const { language } = useLocale();
  const zone = useEventTimeZone();
  return (day: string) => formatEventDate(dayInstant(day, zone), language, "weekdayDayMonthText");
}

export function useIntervalLabel() {
  const { language } = useLocale();
  return (interval: Pick<DayInterval, "startsAt" | "endsAt" | "nextDay">) =>
    `${formatEventClock(interval.startsAt, language)}–${formatEventClock(interval.endsAt, language)}${
      interval.nextDay ? " (+1)" : ""
    }`;
}

/** H62 */
export function ScheduleDays({
  intervals,
  onRemove,
  onEdit,
  onAddDay,
  plannedDays,
  disabled,
}: {
  intervals: AvailabilityInterval[];
  onRemove?: (interval: AvailabilityInterval) => void;
  onEdit?: (interval: AvailabilityInterval) => void;
  plannedDays?: string[];
  onAddDay?: (day: string) => void;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const zone = useEventTimeZone();
  const dayLabel = useDayLabel();
  const intervalLabel = useIntervalLabel();
  const withRanges = scheduleDays(intervals, zone);
  const days = [
    ...withRanges,
    ...(plannedDays ?? [])
      .filter((day) => !withRanges.some((entry) => entry.day === day))
      .map((day) => ({ day, intervals: [] as DayInterval[] })),
  ].sort((a, b) => a.day.localeCompare(b.day));
  if (!days.length) return <EmptyState art="calendar" inline title={t("helpDeskNoSchedule")} />;
  return (
    <div className="divide-y divide-border border-y border-border">
      {days.map(({ day, intervals: list }, index) => (
        <section
          key={day}
          aria-label={dayLabel(day)}
          className="grid min-w-0 gap-x-(--space-within-section) gap-y-2 py-3 sm:grid-cols-[9rem_minmax(0,1fr)]"
        >
          <h4 className="type-subheading tabular-nums">{dayLabel(day)}</h4>
          <div className="min-w-0 space-y-2">
            <ul className="space-y-1">
              {list.map((interval) => (
                <li
                  key={interval.startsAt}
                  className="flex min-h-control items-center justify-between gap-3"
                >
                  <span className="text-sm tabular-nums">{intervalLabel(interval)}</span>
                  <div className="flex gap-2">
                    {onEdit ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={disabled}
                        onClick={() => onEdit(interval)}
                      >
                        {t("edit")}
                        <span className="sr-only">
                          {" "}
                          {dayLabel(day)} {intervalLabel(interval)}
                        </span>
                      </Button>
                    ) : null}
                    {onRemove ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={disabled}
                        onClick={() => onRemove(interval)}
                      >
                        {t("remove")}
                        <span className="sr-only">
                          {" "}
                          {dayLabel(day)} {intervalLabel(interval)}
                        </span>
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
            {onAddDay ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={disabled}
                onClick={() => onAddDay(day)}
              >
                {t("helpDeskAddInterval")}
                <span className="sr-only">: {dayLabel(day)}</span>
              </Button>
            ) : null}
            <DayTrack intervals={list} labels={index === days.length - 1} />
          </div>
        </section>
      ))}
    </div>
  );
}

function DayTrack({ intervals, labels }: { intervals: DayInterval[]; labels: boolean }) {
  return (
    <div aria-hidden="true" className="space-y-1">
      <div className={cn(barTrack(), "relative")}>
        {TICKS.slice(1, -1).map((hour) => (
          <span
            key={hour}
            className="bg-background absolute inset-y-0 w-px"
            style={{ left: `${(hour / 24) * 100}%` }}
          />
        ))}
        {intervals.map((interval) => (
          <span
            key={interval.startsAt}
            className="bg-chart-1 absolute inset-y-0 rounded-full"
            style={{
              left: `${(interval.start / DAY_MINUTES) * 100}%`,
              width: `${((interval.end - interval.start) / DAY_MINUTES) * 100}%`,
            }}
          />
        ))}
      </div>
      {labels ? <HourAxis /> : null}
    </div>
  );
}

export function NowLine({ day, zone }: { day: string; zone: string }) {
  const now = new Date().toISOString();
  if (eventDay(now, zone) !== day) return null;
  return (
    <span
      aria-hidden="true"
      className="bg-foreground pointer-events-none absolute inset-y-0 z-raised w-px shadow-[0_0_0_1px_var(--background)]"
      style={{ left: `${(minuteOfDay(now, zone) / DAY_MINUTES) * 100}%` }}
    />
  );
}

/** 00 · 06 · 12 · 18 · 24 under a day-wide track. */
export function HourAxis() {
  return (
    <div className="relative h-4 type-meta tabular-nums">
      {TICKS.map((hour) => (
        <span
          key={hour}
          className="absolute top-0"
          style={{
            left: `${(hour / 24) * 100}%`,
            transform:
              hour === 0 ? undefined : hour === 24 ? "translateX(-100%)" : "translateX(-50%)",
          }}
        >
          {String(hour).padStart(2, "0")}
        </span>
      ))}
    </div>
  );
}
