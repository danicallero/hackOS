"use client";

import { CaretDoubleLeftIcon } from "@phosphor-icons/react/dist/csr/CaretDoubleLeft";
import { CaretDoubleRightIcon } from "@phosphor-icons/react/dist/csr/CaretDoubleRight";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { useEffect, useId, useRef, useState } from "react";
import { PlainButton } from "@/components/common/plain-button";
import { IconButton } from "@/components/ui/icon-button";
import { formatEventDate, toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { addDays, addMonths, dayToUtc, monthWeeks, weekdayNames } from "@/lib/typed-date";
import { cn } from "@/lib/utils";

export const eventToday = () => toDatetimeLocal(new Date().toISOString()).slice(0, 10);

/** The day a key moves to, or null for a key the grid does not use. */
function movedBy(event: React.KeyboardEvent, day: string): string | null {
  const weekday = (dayToUtc(day).getUTCDay() + 6) % 7;
  switch (event.key) {
    case "ArrowLeft":
      return addDays(day, -1);
    case "ArrowRight":
      return addDays(day, 1);
    case "ArrowUp":
      return addDays(day, -7);
    case "ArrowDown":
      return addDays(day, 7);
    case "Home":
      return addDays(day, -weekday);
    case "End":
      return addDays(day, 6 - weekday);
    case "PageUp":
      return addMonths(day, event.shiftKey ? -12 : -1);
    case "PageDown":
      return addMonths(day, event.shiftKey ? 12 : 1);
    default:
      return null;
  }
}

/** One month to choose a day from (H45, H47). Days are `YYYY-MM-DD`, with no zone. */
export function Calendar({
  value,
  onSelect,
  initialDay,
  min,
  max,
}: {
  /** "" while nothing is chosen. */
  value: string;
  onSelect: (day: string) => void;
  /** The day the calendar opens on while `value` is blank; today by default. */
  initialDay?: string;
  min?: string;
  max?: string;
}) {
  const { t, language } = useLocale();
  const titleId = useId();
  const grid = useRef<HTMLTableElement>(null);
  const focusCursor = useRef(true);
  const today = eventToday();
  const [cursor, setCursor] = useState(value || initialDay || today);
  const outside = (day: string) => Boolean((min && day < min) || (max && day > max));

  useEffect(() => {
    if (!focusCursor.current) return;
    focusCursor.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor]);

  const steps = [
    { label: t("previousYear"), months: -12, Icon: CaretDoubleLeftIcon },
    { label: t("previousMonth"), months: -1, Icon: CaretLeftIcon },
    { label: t("nextMonth"), months: 1, Icon: CaretRightIcon },
    { label: t("nextYear"), months: 12, Icon: CaretDoubleRightIcon },
  ].map(({ label, months, Icon }) => (
    <IconButton
      key={months}
      variant="ghost"
      size="icon-xs"
      label={label}
      onClick={() => setCursor((day) => addMonths(day, months))}
    >
      <Icon aria-hidden="true" />
    </IconButton>
  ));

  return (
    <div data-slot="calendar" className="w-63 space-y-(--space-related)">
      <div className="flex items-center gap-0.5">
        {steps.slice(0, 2)}
        <h2 id={titleId} aria-live="polite" className="flex-1 text-center type-label">
          {formatEventDate(dayToUtc(cursor), language, "monthYearLong", "UTC")}
        </h2>
        {steps.slice(2)}
      </div>
      <table
        ref={grid}
        // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: arrow keys move through the days, which only a grid announces.
        role="grid"
        className="border-collapse"
        aria-labelledby={titleId}
        onKeyDown={(event) => {
          const next = movedBy(event, cursor);
          if (!next) return;
          event.preventDefault();
          focusCursor.current = true;
          setCursor(next);
        }}
      >
        <thead>
          <tr>
            {weekdayNames(language).map((name) => (
              <th
                key={name.long}
                scope="col"
                aria-label={name.long}
                className="h-control-xs p-0 text-center type-meta font-normal"
              >
                {name.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(cursor).map((week) => (
            <tr key={week[0]}>
              {week.map((day) => (
                <td key={day} className="p-0">
                  <PlainButton
                    type="button"
                    data-day={day}
                    tabIndex={day === cursor ? 0 : -1}
                    aria-label={`${formatEventDate(dayToUtc(day), language, "weekdayLong", "UTC")}, ${formatEventDate(dayToUtc(day), language, "dateLong", "UTC")}`}
                    aria-pressed={day === value}
                    aria-current={day === today ? "date" : undefined}
                    aria-disabled={outside(day) || undefined}
                    onClick={() => {
                      if (outside(day)) return;
                      setCursor(day);
                      onSelect(day);
                    }}
                    className={cn(
                      "button-interaction flex size-9 items-center justify-center rounded-control border border-transparent text-sm tabular-nums focus-outline",
                      day.slice(0, 7) !== cursor.slice(0, 7) && "text-muted-foreground",
                      day === today && "border-input font-semibold",
                      outside(day) && "cursor-not-allowed opacity-50",
                      day === value && "bg-primary text-primary-foreground",
                    )}
                  >
                    {Number(day.slice(8))}
                  </PlainButton>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const HALF_HOURS = Array.from(
  { length: 48 },
  (_, index) => `${String(index >> 1).padStart(2, "0")}:${index % 2 ? "30" : "00"}`,
);

/** Every half hour, beside the calendar. Any other time is typed. */
export function TimeList({
  value,
  onSelect,
  min,
  max,
}: {
  /** `HH:MM`, or "". */
  value: string;
  onSelect: (time: string) => void;
  min?: string;
  max?: string;
}) {
  const { t } = useLocale();
  const list = useRef<HTMLDivElement>(null);
  const nearest = HALF_HOURS.findLast((time) => time <= (value || "09:00")) ?? HALF_HOURS[0];
  const [cursor, setCursor] = useState(nearest);

  useEffect(() => {
    const option = list.current?.querySelector<HTMLElement>(`[data-time="${nearest}"]`);
    if (option && list.current)
      list.current.scrollTop =
        option.offsetTop - (list.current.clientHeight - option.offsetHeight) / 2;
  }, [nearest]);

  return (
    <div className="relative w-18 border-l">
      <div
        ref={list}
        role="listbox"
        tabIndex={-1}
        aria-label={t("timeLabel")}
        className="absolute inset-0 overflow-y-auto pl-2"
        onKeyDown={(event) => {
          const index = HALF_HOURS.indexOf(cursor);
          const next = {
            ArrowUp: index - 1,
            ArrowDown: index + 1,
            Home: 0,
            End: HALF_HOURS.length - 1,
          }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          const time = HALF_HOURS[Math.min(Math.max(next, 0), HALF_HOURS.length - 1)];
          setCursor(time);
          list.current?.querySelector<HTMLElement>(`[data-time="${time}"]`)?.focus();
        }}
      >
        {HALF_HOURS.map((time) => {
          const outside = Boolean((min && time < min) || (max && time > max));
          return (
            <PlainButton
              key={time}
              type="button"
              role="option"
              data-time={time}
              aria-selected={time === value}
              aria-disabled={outside || undefined}
              tabIndex={time === cursor ? 0 : -1}
              onClick={() => {
                if (!outside) onSelect(time);
              }}
              className={cn(
                "button-interaction flex h-control-xs w-full items-center justify-center rounded-mark text-sm tabular-nums focus-inset",
                outside && "cursor-not-allowed opacity-50",
                time === value && "bg-primary text-primary-foreground",
              )}
            >
              {time}
            </PlainButton>
          );
        })}
      </div>
    </div>
  );
}
