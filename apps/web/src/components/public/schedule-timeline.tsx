"use client";

import { activityKindLabelKey, toActivityKind } from "@hackos/shared/activity-kinds";
import { instantToWallClock, wallClockToInstant } from "@hackos/shared/event-time";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PlainButton } from "@/components/common/plain-button";
import { SegmentedControl } from "@/components/common/segmented-control";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import {
  DayHeading,
  GAP_SIZE,
  TimeGrid,
  timeAxis,
  timeBlockClass,
  timeBlockTitleClass,
  timeWindows,
} from "@/components/common/time-grid";
import { ActivityDetail } from "@/components/public/activity-detail";
import { ScheduleAgendaRow } from "@/components/public/schedule-agenda-row";
import { CompanyMarks, SpeakerStack } from "@/components/public/schedule-links";
import { currentAndNext } from "@/components/public/schedule-now";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { eventDateFormat } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import { cn } from "@/lib/utils";
import { SCHEDULE_CATEGORY_STYLES } from "./schedule-category-styles";

const LANE_GAP = 4;
interface PositionedItem {
  item: PublicScheduleItem;
  top: number;
  height: number;
  lane: number;
  laneCount: number;
  laneSpan: number;
}
/** An hour fits a block's title, time, place and speakers. */
const HOUR_PX = 72;
/** The sticky day-heading row above the hours (`DayHeading`, h-11) and its rule. */
const HEADING_PX = 45;

export function positionDayItems(
  items: PublicScheduleItem[],
  toY: (t: number) => number,
): PositionedItem[] {
  const positioned = items
    .map((item) => {
      const starts = Date.parse(item.startsAt);
      const ends = Date.parse(item.endsAt);
      const top = toY(starts);
      return {
        item,
        top,
        height: Math.max(24, toY(ends) - top - 4),
        starts,
        ends,
      };
    })
    .sort((a, b) => a.starts - b.starts || b.ends - a.ends);

  const result: PositionedItem[] = [];
  let group: typeof positioned = [];
  let groupBottom = Number.NEGATIVE_INFINITY;

  const placeGroup = () => {
    if (!group.length) return;
    const laneEnds: number[] = [];
    const placed = group.map((entry) => {
      let lane = laneEnds.findIndex((end) => end <= entry.top);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = entry.top + entry.height;
      return { ...entry, lane };
    });
    const laneCount = laneEnds.length;
    result.push(
      ...placed.map((entry) => {
        let laneSpan = 1;
        for (let candidate = entry.lane + 1; candidate < laneCount; candidate++) {
          if (
            placed.some(
              (other) =>
                other.lane === candidate &&
                other.top < entry.top + entry.height &&
                other.top + other.height > entry.top,
            )
          )
            break;
          laneSpan++;
        }
        return { ...entry, laneCount, laneSpan };
      }),
    );
  };

  for (const entry of positioned) {
    if (group.length && entry.top >= groupBottom) {
      placeGroup();
      group = [];
      groupBottom = Number.NEGATIVE_INFINITY;
    }
    group.push(entry);
    groupBottom = Math.max(groupBottom, entry.top + entry.height);
  }
  placeGroup();
  return result;
}

function NowBadge({ live }: { live: boolean }) {
  const { t } = useLocale();
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-1.5 py-px text-xs leading-4 font-semibold uppercase",
        live ? "bg-destructive text-destructive-foreground" : "bg-primary/10 text-primary",
      )}
    >
      {live ? t("scheduleNow") : t("scheduleNext")}
    </span>
  );
}

const nextDate = (key: string) =>
  new Date(Date.parse(`${key}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * H47: the day the program opens on: today, else the next day with
 * activities, so nobody lands on a past day; once everything is over, the
 * event's first day.
 */
export function openingDay(days: string[], today: string, eventDay: string | null) {
  if (days.includes(today)) return today;
  const upcoming = days.find((day) => day > today);
  if (upcoming) return upcoming;
  return eventDay && days.includes(eventDay) ? eventDay : days[0];
}

/** H47: a shared hour grid with bounded scrolling, day/week views and visible activity metadata. */
export function ScheduleTimeline({
  items,
  rangeItems,
  timezone,
  className,
  showResponsible = false,
  emptyTitle,
  renderToolbar,
  eventStartsAt = null,
}: {
  items: PublicScheduleItem[];
  rangeItems?: PublicScheduleItem[];
  timezone: string;
  eventStartsAt?: string | null;
  className?: string;
  showResponsible?: boolean;
  emptyTitle?: string;
  renderToolbar?: (controls: React.ReactNode) => React.ReactNode;
}) {
  const { language, t } = useLocale();
  const now = useNow(30_000);
  const [view, setView] = useState<"day" | "week">("day");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<PublicScheduleItem | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [fitHeight, setFitHeight] = useState(0);
  useEffect(() => {
    const measure = () => {
      const top = frame.current?.getBoundingClientRect().top ?? 0;
      setFitHeight(Math.max(320, window.innerHeight - top - 16));
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (frame.current?.parentElement) observer.observe(frame.current.parentElement);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  const today = instantToWallClock(new Date(now).toISOString(), timezone).slice(0, 10);
  const source = rangeItems ?? items;
  const visibleIds = new Set(items.map((item) => item.id));
  // Red marks what is on right now (like the time marker); primary marks what comes next.
  const { liveIds, nextIds } = useMemo(() => {
    const { live, next } = currentAndNext(items, now);
    return {
      liveIds: new Set(live.map((item) => item.id)),
      nextIds: new Set(next.map((item) => item.id)),
    };
  }, [items, now]);
  const days = useMemo(() => {
    const grouped = new Map<string, PublicScheduleItem[]>();
    for (const item of [...source].sort(
      (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
    )) {
      const first = instantToWallClock(item.startsAt, timezone).slice(0, 10);
      const last = instantToWallClock(item.endsAt, timezone).slice(0, 10);
      for (let day = first; day <= last; day = nextDate(day)) {
        const start = wallClockToInstant(`${day}T00:00`, timezone)!;
        const end = wallClockToInstant(`${nextDate(day)}T00:00`, timezone)!;
        const startsAt = new Date(
          Math.max(Date.parse(item.startsAt), Date.parse(start)),
        ).toISOString();
        const endsAt = new Date(Math.min(Date.parse(item.endsAt), Date.parse(end))).toISOString();
        if (startsAt < endsAt)
          grouped.set(day, [...(grouped.get(day) ?? []), { ...item, startsAt, endsAt }]);
      }
    }
    return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [source, timezone]);
  const dayKeys = days.map(([key]) => key);
  const openingKey = openingDay(
    dayKeys,
    today,
    eventStartsAt ? instantToWallClock(eventStartsAt, timezone).slice(0, 10) : null,
  );
  const activeIndex = Math.max(
    0,
    dayKeys.indexOf(selectedDay && dayKeys.includes(selectedDay) ? selectedDay : openingKey),
  );
  const activeDay = days[activeIndex];
  // The week holds the active day, so switching representation keeps the reader's place.
  const weekStart = Math.max(0, Math.min(activeIndex, days.length - 7));
  const visible =
    view === "day" ? (activeDay ? [activeDay] : []) : days.slice(weekStart, weekStart + 7);
  const dateFormatter = eventDateFormat(language, "weekdayDayMonthLong", timezone);
  const shortDate = eventDateFormat(language, "weekdayDayMonthText", timezone);
  const timeFormatter = eventDateFormat(language, "clock", timezone);
  const hour = (instant: string) => {
    const wall = instantToWallClock(instant, timezone);
    return Number(wall.slice(11, 13)) + Number(wall.slice(14, 16)) / 60;
  };
  // T7: hours with nothing on any shown day fold away.
  const minuteIn = (key: string, instant: string) =>
    instantToWallClock(instant, timezone).slice(0, 10) > key ? 24 * 60 : hour(instant) * 60;
  const windows = timeWindows(
    visible.flatMap(([key, entries]) =>
      entries
        .filter((item) => visibleIds.has(item.id))
        .map((item) => ({
          start: hour(item.startsAt) * 60,
          end: minuteIn(key, item.endsAt),
        })),
    ),
  );
  // The hours stretch so the calendar always uses the window's full height.
  const shownHours = windows.reduce((sum, window) => sum + (window.to - window.from) / 60, 0);
  const gapPx = Math.max(0, windows.length - 1) * GAP_SIZE;
  const hourPx = Math.max(
    HOUR_PX,
    Math.floor((fitHeight - HEADING_PX - gapPx) / Math.max(1, shownHours)),
  );
  const axis = timeAxis(windows, hourPx);
  const nowHour = hour(new Date(now).toISOString());
  const openItem = (item: PublicScheduleItem) =>
    setSelectedItem(items.find((original) => original.id === item.id) ?? item);
  // `/timetable?activity=ID` (company and person pages) opens that activity once.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current || source.length === 0) return;
    deepLinked.current = true;
    const id = Number(new URLSearchParams(window.location.search).get("activity"));
    const target = source.find((item) => item.id === id);
    if (!target) return;
    setSelectedDay(instantToWallClock(target.startsAt, timezone).slice(0, 10));
    setSelectedItem(target);
  }, [source, timezone]);
  function goToNow() {
    setSelectedDay(today);
    if (scroller.current)
      scroller.current.scrollTop = Math.max(
        0,
        axis.offset(hour(new Date(now).toISOString()) * 60) - 80,
      );
  }
  const activeKey = activeDay?.[0];
  const firstMatch = visible
    .flatMap(([, entries]) => entries)
    .find((item) => visibleIds.has(item.id));
  const focusHour = firstMatch ? hour(firstMatch.startsAt) : 8;
  const focusOffset = axis.offset((focusHour >= 6 ? Math.floor(focusHour) : 8) * 60);
  useEffect(() => {
    if (scroller.current && activeKey && view) {
      // H47: position the calendar's own viewport at daytime without moving the page.
      scroller.current.scrollTop = Math.max(
        0,
        window.matchMedia("(max-width: 639px)").matches && view === "day" ? 0 : focusOffset,
      );
    }
  }, [activeKey, view, focusOffset]);
  if (!activeDay || items.length === 0)
    return (
      <div className="space-y-3">
        {renderToolbar?.(null)}
        <EmptyState
          art={emptyTitle ? "search" : "calendar"}
          title={emptyTitle ?? t("schedulePending")}
        />
      </div>
    );
  // In day view the grid's own header switches day: one control instead of a row of chips above it.
  const dayHeader = (
    <div className="flex h-11 items-center gap-1 px-2">
      {days.length > 1 && (
        <>
          <IconButton
            label={t("schedulePreviousDay")}
            variant="ghost"
            disabled={activeIndex === 0}
            onClick={() => setSelectedDay(dayKeys[activeIndex - 1])}
          >
            <CaretLeftIcon aria-hidden="true" />
          </IconButton>
          <IconButton
            label={t("scheduleNextDay")}
            variant="ghost"
            disabled={activeIndex === days.length - 1}
            onClick={() => setSelectedDay(dayKeys[activeIndex + 1])}
          >
            <CaretRightIcon aria-hidden="true" />
          </IconButton>
        </>
      )}
      <span
        aria-live="polite"
        className="flex min-w-0 items-center gap-(--space-related) ps-1 type-label"
      >
        <span className="block truncate first-letter:uppercase">
          {dateFormatter.format(new Date(activeDay[1][0].startsAt))}
        </span>
        {activeDay[0] === today && (
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-destructive" />
        )}
      </span>
    </div>
  );
  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      {dayKeys.includes(today) && (view === "week" || activeDay[0] !== today) && (
        <Button variant="outline" onClick={goToNow}>
          {t("today")}
        </Button>
      )}
      <SegmentedControl
        label={t("schedule")}
        value={view}
        onValueChange={setView}
        items={[
          { value: "day", label: t("calendarDay") },
          { value: "week", label: t("calendarWeek") },
        ]}
      />
    </div>
  );
  return (
    <div className={cn("space-y-4", className)}>
      {renderToolbar ? renderToolbar(controls) : controls}
      <div ref={frame}>
        <TimeGrid
          fill
          resources={visible.map(([key]) => ({ key, label: key }))}
          axis={axis}
          now={{
            resource: today,
            minute: nowHour * 60,
            label: timeFormatter.format(new Date(now)),
            iso: new Date(now).toISOString(),
          }}
          scrollerRef={scroller}
          gridClassName={cn(view === "day" && "hidden sm:grid")}
          above={
            view === "day" && (
              <div className="pb-2 sm:hidden">
                <div className="sticky top-0 z-raised bg-shell">{dayHeader}</div>
                {activeDay[1].some((item) => visibleIds.has(item.id)) ? (
                  activeDay[1]
                    .filter((item) => visibleIds.has(item.id))
                    .map((item, index, shown) => (
                      <ScheduleAgendaRow
                        key={item.id}
                        item={item}
                        kind={toActivityKind(item.type) ?? "activity"}
                        start={timeFormatter.format(new Date(item.startsAt))}
                        end={timeFormatter.format(new Date(item.endsAt))}
                        live={liveIds.has(item.id)}
                        past={Date.parse(item.endsAt) <= now}
                        first={index === 0}
                        last={index === shown.length - 1}
                        badge={
                          liveIds.has(item.id) || nextIds.has(item.id) ? (
                            <NowBadge live={liveIds.has(item.id)} />
                          ) : null
                        }
                        onOpen={() => openItem(item)}
                      />
                    ))
                ) : (
                  <EmptyState
                    art={emptyTitle ? "search" : "calendar"}
                    title={emptyTitle ?? t("schedulePending")}
                    className="py-10"
                  />
                )}
              </div>
            )
          }
          renderHeader={({ key }, index) =>
            view === "day" ? (
              dayHeader
            ) : (
              <DayHeading
                label={shortDate.format(new Date(visible[index][1][0].startsAt))}
                isToday={key === today}
              />
            )
          }
          renderResource={({ key }, index) => {
            const entries = visible[index][1];
            const toY = (instant: number) => {
              const iso = new Date(instant).toISOString();
              const wall = instantToWallClock(iso, timezone);
              return axis.offset(wall.slice(0, 10) > key ? 24 * 60 : hour(iso) * 60);
            };
            const positioned = positionDayItems(
              entries.filter((item) => visibleIds.has(item.id)),
              toY,
            );
            return positioned.map(
              ({ item, top, height: itemHeight, lane, laneCount, laneSpan }) => (
                <PlainButton
                  key={item.id}
                  type="button"
                  onClick={() => openItem(item)}
                  className={cn(
                    "button-interaction",
                    timeBlockClass(itemHeight),
                    SCHEDULE_CATEGORY_STYLES[toActivityKind(item.type) ?? "activity"],
                    liveIds.has(item.id) && "ring-2 ring-destructive/70",
                    nextIds.has(item.id) && "ring-2 ring-primary/50",
                  )}
                  style={{
                    top,
                    height: itemHeight,
                    width: `calc(${(100 * laneSpan) / laneCount}% - ${LANE_GAP}px)`,
                    left: `calc(${(lane * 100) / laneCount}% + 2px)`,
                  }}
                >
                  <span className="flex w-full min-w-0 shrink-0 items-center gap-(--space-related)">
                    <span className={timeBlockTitleClass(itemHeight)}>{item.title}</span>
                    {itemHeight >= 42 && (liveIds.has(item.id) || nextIds.has(item.id)) && (
                      <NowBadge live={liveIds.has(item.id)} />
                    )}
                  </span>
                  {itemHeight >= 42 && (
                    <span className="block max-w-full shrink-0 truncate text-xs opacity-80">
                      {/* Side-by-side items are narrow: the time is the useful part. */}
                      {laneCount === 1 &&
                        `${t(activityKindLabelKey(toActivityKind(item.type) ?? "activity"))}, `}
                      {`${timeFormatter.format(new Date(item.startsAt))}–${timeFormatter.format(new Date(item.endsAt))}`}
                      {itemHeight < 88 && item.location && `, ${item.location}`}
                    </span>
                  )}
                  {itemHeight >= 88 && item.location && (
                    <span
                      className={cn(
                        "mt-1 flex min-w-0 max-w-full shrink-0 items-center gap-1 text-xs opacity-80",
                        (item.speakers?.length ?? 0) +
                          (item.guestSpeakers?.length ?? 0) +
                          (item.enterprises?.length ?? 0) >
                          0 &&
                          laneCount === 1 &&
                          "max-w-1/2",
                      )}
                    >
                      <MapPinIcon aria-hidden="true" className="size-3 shrink-0" />
                      <span className="truncate">{item.location}</span>
                    </span>
                  )}
                  {itemHeight >= 96 && (
                    <span className="absolute right-1.5 bottom-1.5 flex max-w-1/2 items-center gap-2">
                      {laneCount === 1 && <CompanyMarks enterprises={item.enterprises ?? []} />}
                      <SpeakerStack
                        speakers={item.speakers ?? []}
                        guests={item.guestSpeakers}
                        max={laneCount > 1 ? 2 : 3}
                        large={itemHeight >= 72}
                      />
                    </span>
                  )}
                </PlainButton>
              ),
            );
          }}
        />
      </div>
      <SidePanelEditor
        open={selectedItem !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedItem(null);
        }}
        title={selectedItem?.title ?? ""}
        description={
          selectedItem
            ? `${dateFormatter.format(new Date(selectedItem.startsAt))}, ${timeFormatter.format(new Date(selectedItem.startsAt))}–${timeFormatter.format(new Date(selectedItem.endsAt))}`
            : undefined
        }
        icon={CalendarDotsIcon}
      >
        {selectedItem && <ActivityDetail item={selectedItem} showResponsible={showResponsible} />}
      </SidePanelEditor>
    </div>
  );
}
