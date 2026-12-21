"use client";

import { DEFAULT_ACTIVITY_KIND, toActivityKind } from "@hackos/shared/activity-kinds";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { instantToWallClock } from "@hackos/shared/event-time";
import { useEffect, useId, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { DateTimeInput } from "@/components/common/datetime-input";
import { EmptyState } from "@/components/common/empty-state";
import {
  DayHeading,
  type TimeAxis,
  TimeGrid,
  timeAxis,
  timeWindows,
} from "@/components/common/time-grid";
import { SCHEDULE_CATEGORY_STYLES } from "@/components/public/schedule-category-styles";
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
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { cn } from "@/lib/utils";
import { dayInstant } from "../help-desk/schedule";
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

/** Pointer travel below this, on both axes, is a click. */
const CLICK_SLOP_PX = 4;
/** Where an empty calendar opens. */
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

const travelled = (drag: Drag, event: React.PointerEvent) =>
  drag.moved ||
  Math.abs(event.clientX - drag.x) >= CLICK_SLOP_PX ||
  Math.abs(event.clientY - drag.y) >= CLICK_SLOP_PX;

function usePublicEvent() {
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

const blockBox = (axis: TimeAxis, start: number, end: number) => {
  const { top, height } = axis.place(start, end) as { top: number; height: number };
  return { top, height: Math.max(24, height - 4) };
};

export function ScheduleCalendar({
  items,
  canEdit = false,
  onCreate,
  onEdit,
  onUpdate,
}: {
  items: PublicScheduleItem[];
  canEdit?: boolean;
  onCreate?: (range: Range) => void;
  onEdit?: (item: PublicScheduleItem) => void;
  onUpdate?: (item: PublicScheduleItem) => void;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const [extraDay, setExtraDay] = useState("");
  const [drag, setDrag] = useState<Drag | null>(null);
  const [confirm, setConfirm] = useState<{ item: PublicScheduleItem; range: Range } | null>(null);
  const [refocus, setRefocus] = useState<{ id: number } | null>(null);
  const { open: confirmOpen, value: confirmed, key: confirmKey } = useOverlayPresence(confirm);
  const tracks = useRef<(HTMLDivElement | null)[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const saving = useRef(false);
  const hintId = useId();
  const extraDayId = useId();
  const publicEvent = usePublicEvent();
  const rowDays = calendarDays(items, eventDays(publicEvent, zone), extraDay, zone);
  const rows = calendarLanes(items, rowDays, zone);
  const starts = rows.flat().map((piece) => piece.start);
  // T7: hours with nothing on any day fold away; the hour either side stays to create or drag into.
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
  useEffect(() => {
    if (!dragging) return;
    const cancel = (key: KeyboardEvent) => {
      if (key.key !== "Escape") return;
      key.preventDefault();
      setDrag(null);
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, [dragging]);

  // A retimed item can be remounted on another row, which drops focus to the body.
  useEffect(() => {
    if (!refocus || document.activeElement !== document.body) return;
    root.current?.querySelector<HTMLElement>(`[data-item-id="${refocus.id}"]`)?.focus();
  }, [refocus]);

  function locate(event: React.PointerEvent) {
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
    if (!canEdit || saving.current || event.button !== 0) return;
    event.currentTarget.closest("fieldset")?.setPointerCapture(event.pointerId);
    const anchor = locate(event);
    const { clientX: x, clientY: y } = event;
    setDrag({ mode, item, anchor, at: anchor, x, y, moved: false });
  }
  async function save(item: PublicScheduleItem, range: Range) {
    if (saving.current) return;
    saving.current = true;
    try {
      onUpdate?.(await logisticsApi.updateSchedule(item.id, range));
      setRefocus({ id: item.id });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotMoveScheduleItem")), t("toastMoveActivity"));
    } finally {
      saving.current = false;
    }
  }
  function apply(item: PublicScheduleItem, range: Range | null) {
    if (saving.current) return;
    if (!range) {
      toast.error(t("scheduleCalendarInvalidTime"));
      return;
    }
    if (
      Date.parse(range.startsAt) === Date.parse(item.startsAt) &&
      Date.parse(range.endsAt) === Date.parse(item.endsAt)
    )
      return;
    if (item.visibility === "shown") setConfirm({ item, range });
    else void save(item, range);
  }
  function finish(event: React.PointerEvent) {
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
      apply(drag.item, draggedRange(drag.item, drag.mode, span, rowDays, zone));
    }
  }
  function previewOn(row: number) {
    if (!drag?.moved) return null;
    const span = preview(drag);
    const from = Math.max(0, span.start - row * DAY_MINUTES);
    const to = Math.min(DAY_MINUTES, span.end - row * DAY_MINUTES);
    if (to <= from) return null;
    const { start, end } = drag.item ? visualPiece(from, to) : { start: from, end: to };
    return (
      <span
        data-calendar-preview=""
        className="pointer-events-none absolute inset-x-1 z-sticky rounded-control bg-chart-1/40 px-2 text-xs font-medium"
        style={blockBox(axis, start, end)}
      >
        {drag.item?.title}
      </span>
    );
  }
  const kinds = [...new Set(items.map((i) => toActivityKind(i.type) ?? DEFAULT_ACTIVITY_KIND))];
  return (
    <div ref={root} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-(--page-section-gap) gap-y-2">
        <ul className="type-label flex flex-wrap items-center gap-x-4 gap-y-1">
          {kinds.map((kind) => (
            <li key={kind} className="inline-flex items-center gap-(--space-related)">
              <span
                aria-hidden="true"
                className={cn("size-3 rounded-control border-l-4", SCHEDULE_CATEGORY_STYLES[kind])}
              />
              {scheduleTypeLabel(kind, t)}
            </li>
          ))}
        </ul>
        {canEdit && (
          <label htmlFor={extraDayId} className="flex items-center gap-2 text-sm">
            {t("scheduleCalendarAddDay")}
            <DateTimeInput
              id={extraDayId}
              type="date"
              clearable={false}
              className="w-auto"
              value={extraDay}
              onChange={setExtraDay}
            />
          </label>
        )}
      </div>
      {canEdit && (
        <p id={hintId} className="sr-only">
          {t("scheduleCalendarKeyboardHint")}
        </p>
      )}
      {rowDays.length === 0 ? (
        <EmptyState art="calendar" inline title={t("noScheduleItemsYet")} />
      ) : (
        <fieldset
          aria-label={t("scheduleCalendar")}
          className="min-w-0"
          onPointerDown={(event) => {
            if ((event.target as HTMLElement).hasAttribute("data-calendar-track"))
              begin(event, "create");
          }}
          onPointerMove={(event) => {
            if (drag) setDrag({ ...drag, at: locate(event), moved: travelled(drag, event) });
          }}
          onPointerUp={finish}
          onPointerCancel={() => setDrag(null)}
        >
          <TimeGrid
            resources={rowDays.map((day) => ({ key: day, label: day }))}
            axis={axis}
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
              const widths = clusterWidths(rows[row]);
              return (
                <>
                  {rows[row].map((piece) => {
                    const width = widths.get(piece.item.id) ?? 1;
                    return (
                      <CalendarItem
                        key={piece.item.id}
                        piece={piece}
                        row={row}
                        zone={zone}
                        style={{
                          ...blockBox(axis, piece.start, piece.end),
                          left: `calc(${(piece.lane / width) * 100}% + 2px)`,
                          width: `calc(${100 / width}% - 4px)`,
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
      {confirmed && (
        <AlertModal
          key={confirmKey}
          open={confirmOpen}
          title={t("scheduleCalendarConfirmTitle")}
          description={t("scheduleCalendarConfirmDescription")}
          cancelLabel={t("cancel")}
          confirmLabel={t("scheduleCalendarConfirm")}
          onOpenChange={(open) => {
            if (open) return;
            setConfirm(null);
            setRefocus({ id: confirmed.item.id });
          }}
          onConfirm={() => {
            const { item, range } = confirmed;
            setConfirm(null);
            setRefocus({ id: item.id });
            void save(item, range);
          }}
        />
      )}
    </div>
  );
}
