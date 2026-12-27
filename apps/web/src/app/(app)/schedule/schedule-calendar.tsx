"use client";

import { DEFAULT_ACTIVITY_KIND, toActivityKind } from "@hackos/shared/activity-kinds";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { instantToWallClock } from "@hackos/shared/event-time";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { useEffect, useId, useRef, useState } from "react";
import { LIFTED } from "@/components/common/drag-handle";
import { EmptyState } from "@/components/common/empty-state";
import {
  DayHeading,
  type TimeAxis,
  TimeGrid,
  timeAxis,
  timeBlockClass,
  timeBlockTitleClass,
  timeWindows,
} from "@/components/common/time-grid";
import { dayInstant } from "@/components/help-desk/schedule";
import { SCHEDULE_CATEGORY_STYLES } from "@/components/public/schedule-category-styles";
import { useEdgeFade } from "@/hooks/use-edge-fade";
import { usePickUp } from "@/hooks/use-pick-up";
import { useTravel } from "@/hooks/use-travel";
import { apiErrorText } from "@/lib/api-error-text";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem } from "@/lib/logistics";
import { getPublicEvent } from "@/lib/public-content";
import {
  DAY_MINUTES,
  type DragMode,
  dragged,
  SNAP_MINUTES,
  type Span,
} from "@/lib/timeline-geometry";
import { toast } from "@/lib/toast";
import type { PublicEvent } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CalendarItem } from "./calendar-item";
import {
  calendarDays,
  calendarLanes,
  clusterWidths,
  createdRange,
  draggedRange,
  type EditMode,
  eventDays,
  nudgedRange,
  type Range,
  rowSpan,
  visualPiece,
} from "./calendar-model";
import { scheduleDayLabel } from "./schedule-model";
import { offerRetimeUndo } from "./schedule-retime";

const CLICK_SLOP_PX = 4;
const EDGE_SCROLL_PX = 48;
const EDGE_SCROLL_STEP = 10;
const MORNING = 8;

function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

type Drag = {
  mode: DragMode;
  item?: PublicScheduleItem;
  anchor: number;
  at: number;
  x: number;
  y: number;
  moved: boolean;
};

type Point = { clientX: number; clientY: number };

const travelled = (drag: Drag, event: Point) =>
  drag.moved ||
  Math.abs(event.clientX - drag.x) >= CLICK_SLOP_PX ||
  Math.abs(event.clientY - drag.y) >= CLICK_SLOP_PX;

export function usePublicEvent() {
  const [event, setEvent] = useState<PublicEvent | null>(null);
  useEffect(() => {
    let live = true;
    getPublicEvent().then(
      (value) => live && setEvent(value),
      () => live && setEvent(null),
    );
    return () => {
      live = false;
    };
  }, []);
  return event;
}

/** An hour fits a block's title, time and place. */
const HOUR_PX = 96;

const clock = (minute: number) => {
  const inDay = minute % DAY_MINUTES;
  return `${String(Math.floor(inDay / 60)).padStart(2, "0")}:${String(inDay % 60).padStart(2, "0")}`;
};

/** How far to scroll when the pointer is by an edge, faster the closer it gets. */
function edgeStep(position: number, start: number, end: number) {
  const into = (distance: number) =>
    Math.min(1, Math.max(0, 1 - distance / EDGE_SCROLL_PX)) * EDGE_SCROLL_STEP;
  return Math.round(into(end - position) - into(position - start));
}

const blockBox = (axis: TimeAxis, start: number, end: number) => {
  const { top, height } = axis.place(start, end) as { top: number; height: number };
  return { top, height: Math.max(24, height - 4) };
};

export function ScheduleCalendar({
  items,
  canEdit = false,
  extraDay = "",
  onCreate,
  onEdit,
  onUpdate,
}: {
  items: PublicScheduleItem[];
  canEdit?: boolean;
  /** A day to show even though nothing happens on it yet. */
  extraDay?: string;
  onCreate?: (range: Range) => void;
  onEdit?: (item: PublicScheduleItem) => void;
  onUpdate?: (item: PublicScheduleItem) => void;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const [drag, setDrag] = useState<Drag | null>(null);
  const [refocus, setRefocus] = useState<{ id: number; preventScroll: boolean } | null>(null);
  const tracks = useRef<(HTMLDivElement | null)[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const legend = useRef<HTMLUListElement>(null);
  useEdgeFade(legend);
  const saving = useRef(new Set<number>());
  const justDropped = useRef<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const pointer = useRef<Point>({ clientX: 0, clientY: 0 });
  const hintId = useId();
  const publicEvent = usePublicEvent();
  const rowDays = calendarDays(items, eventDays(publicEvent, zone), extraDay, zone);
  const rows = calendarLanes(items, rowDays, zone);
  const starts = rows.flat().map((piece) => piece.start);
  // T7: empty hours fold away, keeping one either side to create or drag into.
  const axis = timeAxis(
    timeWindows(rows.flat(), { fallback: { from: MORNING * 60, to: 20 * 60 } }),
    HOUR_PX,
  );
  const scrollMinute = starts.length > 0 ? Math.max(0, Math.min(...starts) - 60) : MORNING * 60;
  const now = useNow();
  const nowWall = now === null ? "" : instantToWallClock(new Date(now).toISOString(), zone);
  const today = nowWall.slice(0, 10);
  const total = rowDays.length * DAY_MINUTES;
  const preview = (value: Drag): Span =>
    value.mode === "create"
      ? { start: Math.min(value.anchor, value.at), end: Math.max(value.anchor, value.at) }
      : dragged(
          value.mode,
          rowSpan(value.item as PublicScheduleItem, rowDays, zone),
          value.at - value.anchor,
          0,
          total,
        );

  const dragging = drag !== null;
  const pickUp = usePickUp(dragging, () => setDrag(null));

  const locateLatest = useRef(locate);
  locateLatest.current = locate;
  const moving = drag?.moved === true;
  useEffect(() => {
    if (!moving) return;
    let frame = 0;
    const follow = () => {
      const element = scroller.current;
      if (element) {
        const box = element.getBoundingClientRect();
        const { clientX, clientY } = pointer.current;
        element.scrollBy(
          edgeStep(clientX, box.left, box.right),
          edgeStep(clientY, box.top, box.bottom),
        );
        // What is under a still pointer changes as the calendar scrolls.
        const at = locateLatest.current(pointer.current);
        setDrag((current) => (current && current.at !== at ? { ...current, at } : current));
      }
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [moving]);

  // A retimed item can remount on another row, dropping focus to the body.
  useEffect(() => {
    if (!refocus || document.activeElement !== document.body) return;
    root.current
      ?.querySelector<HTMLElement>(`[data-item-id="${refocus.id}"]`)
      ?.focus({ preventScroll: refocus.preventScroll });
  }, [refocus]);

  function locate(event: Point) {
    let row = 0;
    let distance = Infinity;
    tracks.current.forEach((track, index) => {
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const d =
        event.clientX < rect.left
          ? rect.left - event.clientX
          : Math.max(0, event.clientX - rect.right);
      if (d < distance) {
        distance = d;
        row = index;
      }
    });
    const rect = tracks.current[row]?.getBoundingClientRect();
    if (!rect) return row * DAY_MINUTES;
    const minute = axis.minuteAt(event.clientY - rect.top);
    const snapped = Math.round(minute / SNAP_MINUTES) * SNAP_MINUTES;
    return row * DAY_MINUTES + Math.min(DAY_MINUTES, Math.max(0, snapped));
  }
  function begin(event: React.PointerEvent, mode: DragMode, item?: PublicScheduleItem) {
    if (!canEdit || (item && saving.current.has(item.id)) || event.button !== 0) return;
    const surface = event.currentTarget.closest("fieldset");
    const { clientX: x, clientY: y, pointerId } = event;
    pointer.current = { clientX: x, clientY: y };
    const touch = event.pointerType === "touch";
    pickUp.press(
      event,
      () => {
        surface?.setPointerCapture(pointerId);
        const anchor = locate({ clientX: x, clientY: y });
        setDrag({ mode, item, anchor, at: anchor, x, y, moved: touch });
      },
      () => item && onEdit?.(item),
    );
  }
  function follow(event: React.PointerEvent) {
    pickUp.move(event);
    if (!drag) return;
    pointer.current = { clientX: event.clientX, clientY: event.clientY };
    setDrag({ ...drag, at: locate(event), moved: travelled(drag, event) });
  }
  async function save(item: PublicScheduleItem, range: Range, dropped: boolean) {
    if (saving.current.has(item.id)) return;
    saving.current.add(item.id);
    // Shown at its new time at once: waiting for the server would send it back and forth.
    onUpdate?.({ ...item, ...range });
    if (dropped) justDropped.current = String(item.id);
    // A dropped activity is already where the person is looking.
    setRefocus({ id: item.id, preventScroll: dropped });
    try {
      onUpdate?.(await logisticsApi.updateSchedule(item.id, range));
      if (item.visibility === "shown") offerRetimeUndo(t, item, (restored) => onUpdate?.(restored));
    } catch (err) {
      onUpdate?.(item);
      toast.error(apiErrorText(err, t, t("couldNotMoveScheduleItem")), t("toastMoveActivity"));
    } finally {
      saving.current.delete(item.id);
    }
  }
  function apply(item: PublicScheduleItem, range: Range | null, dropped = false) {
    if (saving.current.has(item.id)) return;
    if (!range) {
      toast.error(t("scheduleCalendarInvalidTime"));
      return;
    }
    if (
      Date.parse(range.startsAt) === Date.parse(item.startsAt) &&
      Date.parse(range.endsAt) === Date.parse(item.endsAt)
    )
      return;
    void save(item, range, dropped);
  }
  function finish(event: React.PointerEvent) {
    if (pickUp.release()) return;
    if (!drag) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDrag(null);
    if (!travelled(drag, event)) {
      if (drag.item) onEdit?.(drag.item);
      return;
    }
    const span = preview({ ...drag, at: locate(event) });
    if (drag.mode === "create") {
      if (span.end - span.start < SNAP_MINUTES) return;
      const range = createdRange(span, rowDays, zone);
      if (range) onCreate?.(range);
      else toast.error(t("scheduleCalendarInvalidTime"));
    } else if (drag.item) {
      const current = rowSpan(drag.item, rowDays, zone);
      if (span.start === current.start && span.end === current.end) return;
      apply(drag.item, draggedRange(drag.item, drag.mode, span, rowDays, zone), true);
    }
  }
  function laneBox(piece: (typeof rows)[number][number], row: number) {
    const width = clusterWidths(rows[row]).get(piece.item.id) ?? 1;
    return {
      left: `calc(${(piece.lane / width) * 100}% + 2px)`,
      width: `calc(${100 / width}% - 4px)`,
    };
  }
  function previewOn(row: number) {
    if (!drag?.moved) return null;
    const span = preview(drag);
    const from = Math.max(0, span.start - row * DAY_MINUTES);
    const to = Math.min(DAY_MINUTES, span.end - row * DAY_MINUTES);
    if (to <= from) return null;
    const { start, end } = drag.item ? visualPiece(from, to) : { start: from, end: to };
    const box = blockBox(axis, start, end);
    const lane = rows[row].find((piece) => piece.item.id === drag.item?.id);
    return (
      <span
        data-calendar-preview=""
        className={cn(
          "pointer-events-none absolute z-2 overflow-hidden rounded-control bg-background transition-[top,height] duration-(--motion-instant) motion-reduce:transition-none",
          LIFTED,
        )}
        style={{ ...box, ...(lane ? laneBox(lane, row) : { left: 2, right: 2 }) }}
      >
        <span
          className={cn(
            timeBlockClass(box.height),
            "inset-0",
            SCHEDULE_CATEGORY_STYLES[toActivityKind(drag.item?.type) ?? DEFAULT_ACTIVITY_KIND],
          )}
        >
          {drag.item && (
            <span className={cn(timeBlockTitleClass(box.height), "w-full")}>
              {resolveScheduleText(drag.item, language).title}
            </span>
          )}
          {(!drag.item || box.height >= 42) && (
            <span className="w-full truncate type-label tabular-nums">
              {clock(span.start)}–{clock(span.end)}
            </span>
          )}
        </span>
      </span>
    );
  }
  const places = items.map((item) => [item.id, item.startsAt, item.endsAt]);
  useTravel(scroller, JSON.stringify(places), justDropped);
  const kinds = [...new Set(items.map((i) => toActivityKind(i.type) ?? DEFAULT_ACTIVITY_KIND))];
  return (
    <div ref={root} className="space-y-2">
      {kinds.length > 0 && (
        <ul
          ref={legend}
          className="type-label flex items-center gap-x-4 gap-y-1 max-sm:edge-fade max-sm:relative max-sm:overflow-x-auto max-sm:scrollbar-none sm:flex-wrap"
        >
          {kinds.map((kind) => (
            <li
              key={kind}
              className="inline-flex shrink-0 items-center gap-(--space-related) whitespace-nowrap"
            >
              <span
                aria-hidden="true"
                className={cn("size-3 rounded-control border-l-4", SCHEDULE_CATEGORY_STYLES[kind])}
              />
              {scheduleTypeLabel(kind, t)}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <p id={hintId} className="sr-only">
          {t("scheduleCalendarKeyboardHint")}
        </p>
      )}
      {rowDays.length === 0 ? (
        <EmptyState art="schedule" inline title={t("noScheduleItemsYet")} />
      ) : (
        <fieldset
          ref={pickUp.surface}
          aria-label={t("scheduleCalendar")}
          className={cn(
            "min-w-0",
            moving && "select-none",
            moving && (drag.mode === "move" ? "**:cursor-grabbing!" : "**:cursor-ns-resize!"),
          )}
          onPointerDown={(event) => {
            if ((event.target as HTMLElement).hasAttribute("data-calendar-track"))
              begin(event, "create");
          }}
          onPointerMove={follow}
          onPointerUp={finish}
          onPointerCancel={() => {
            pickUp.drop();
            setDrag(null);
          }}
        >
          <TimeGrid
            resources={rowDays.map((day) => ({ key: day, label: day }))}
            axis={axis}
            scrollerRef={scroller}
            now={
              now === null
                ? null
                : {
                    resource: today,
                    minute: Number(nowWall.slice(11, 13)) * 60 + Number(nowWall.slice(14, 16)),
                    label: nowWall.slice(11, 16),
                    iso: new Date(now).toISOString(),
                  }
            }
            scrollKey={rowDays[0]}
            scrollTo={scrollMinute}
            renderHeader={({ key: day }) => (
              <DayHeading
                label={scheduleDayLabel(dayInstant(day, zone), language, zone)}
                isToday={day === today}
              />
            )}
            resourceProps={(_, row) => ({
              ref: (node) => {
                tracks.current[row] = node;
              },
              "data-calendar-track": "",
              className: cn(canEdit && "cursor-crosshair touch-pan-x touch-pan-y"),
            })}
            renderResource={(_, row) => {
              return (
                <>
                  {rows[row].map((piece) => {
                    return (
                      <CalendarItem
                        key={piece.item.id}
                        piece={piece}
                        row={row}
                        zone={zone}
                        style={{
                          ...blockBox(axis, piece.start, piece.end),
                          ...laneBox(piece, row),
                        }}
                        canEdit={canEdit}
                        dragging={Boolean(drag?.moved) && drag?.item?.id === piece.item.id}
                        hintId={hintId}
                        onDragStart={(event, mode: EditMode) => begin(event, mode, piece.item)}
                        onEdit={() => onEdit?.(piece.item)}
                        onNudge={(mode, minutes) =>
                          apply(piece.item, nudgedRange(piece.item, mode, minutes))
                        }
                      />
                    );
                  })}
                  {previewOn(row)}
                </>
              );
            }}
          />
        </fieldset>
      )}
    </div>
  );
}
