"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { apiErrorText } from "@/lib/api-error-text";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem } from "@/lib/logistics";
import { getPublicEvent } from "@/lib/public-content";
import {
  DAY_MINUTES,
  type DragMode,
  dragged,
  minuteAt,
  SNAP_MINUTES,
  type Span,
} from "@/lib/timeline-geometry";
import { toast } from "@/lib/toast";
import type { PublicEvent } from "@/lib/types";
import { cn } from "@/lib/utils";
import { dayInstant } from "../help-desk/schedule";
import { HourAxis } from "../help-desk/schedule-view";
import { CalendarItem } from "./calendar-item";
import {
  calendarDays,
  calendarLanes,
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

export function ScheduleCalendar({
  items,
  canEdit,
  onCreate,
  onEdit,
  onUpdate,
}: {
  items: PublicScheduleItem[];
  canEdit: boolean;
  onCreate: (range: Range) => void;
  onEdit: (item: PublicScheduleItem) => void;
  onUpdate: (item: PublicScheduleItem) => void;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const [extraDay, setExtraDay] = useState("");
  const [drag, setDrag] = useState<Drag | null>(null);
  const [confirm, setConfirm] = useState<{ item: PublicScheduleItem; range: Range } | null>(null);
  const [refocus, setRefocus] = useState<{ id: number } | null>(null);
  const tracks = useRef<(HTMLDivElement | null)[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const saving = useRef(false);
  const hintId = useId();
  const publicEvent = usePublicEvent();
  const rowDays = calendarDays(items, eventDays(publicEvent, zone), extraDay, zone);
  const rows = calendarLanes(items, rowDays, zone);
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
        event.clientY < rect.top
          ? rect.top - event.clientY
          : Math.max(0, event.clientY - rect.bottom);
      if (d < distance) {
        distance = d;
        row = index;
      }
    });
    const rect = tracks.current[row]?.getBoundingClientRect();
    return row * DAY_MINUTES + (rect ? minuteAt(event.clientX, rect.left, rect.width) : 0);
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
      onUpdate(await logisticsApi.updateSchedule(item.id, range));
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
      if (drag.item) onEdit(drag.item);
      return;
    }
    const span = preview({ ...drag, at: locate(event) });
    if (drag.mode === "create") {
      if (span.end - span.start < SNAP_MINUTES) return;
      const range = createdRange(span, rowDays, zone);
      if (range) onCreate(range);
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
        className="pointer-events-none absolute inset-y-1 rounded bg-chart-1/40 px-2 text-xs font-medium"
        style={{
          left: `${(start / DAY_MINUTES) * 100}%`,
          width: `${((end - start) / DAY_MINUTES) * 100}%`,
        }}
      >
        {drag.item?.title}
      </span>
    );
  }
  return (
    <div ref={root} className="space-y-4">
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="calendar-day" className="text-sm">
            {t("scheduleCalendarAddDay")}
          </label>
          <input
            id="calendar-day"
            type="date"
            className="rounded-control border bg-background px-2 py-1 text-sm"
            value={extraDay}
            onChange={(event) => setExtraDay(event.target.value)}
          />
          <span id={hintId} className="text-muted-foreground text-sm">
            {t("scheduleCalendarKeyboardHint")}
          </span>
        </div>
      )}
      {rowDays.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("noScheduleItemsYet")}</p>
      ) : (
        <div className="overflow-x-auto">
          <fieldset
            aria-label={t("scheduleCalendar")}
            className="min-w-[48rem] divide-y border-y"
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
            {rowDays.map((day, row) => {
              const pieces = rows[row];
              const lanes = Math.max(1, ...pieces.map((piece) => piece.lane + 1));
              return (
                <section
                  key={day}
                  className="grid grid-cols-[9rem_minmax(0,1fr)] items-start gap-4 py-3"
                >
                  <h3 className="type-subheading">
                    {scheduleDayLabel(dayInstant(day, zone), language, zone)}
                  </h3>
                  <div>
                    <div
                      ref={(node) => {
                        tracks.current[row] = node;
                      }}
                      data-calendar-track=""
                      className={cn(
                        "relative w-full rounded-control bg-muted",
                        canEdit && "cursor-crosshair touch-pan-y",
                      )}
                      style={{ height: `${lanes * 40 + 8}px` }}
                    >
                      {[6, 12, 18].map((hour) => (
                        <span
                          key={hour}
                          className="pointer-events-none absolute inset-y-0 w-px bg-background"
                          style={{ left: `${(hour / 24) * 100}%` }}
                        />
                      ))}
                      {pieces.map((piece) => (
                        <CalendarItem
                          key={piece.item.id}
                          piece={piece}
                          row={row}
                          zone={zone}
                          canEdit={canEdit}
                          dragging={Boolean(drag?.moved) && drag?.item?.id === piece.item.id}
                          hintId={hintId}
                          onDragStart={(event, mode: EditMode) => begin(event, mode, piece.item)}
                          onEdit={() => onEdit(piece.item)}
                          onNudge={(mode, minutes) =>
                            apply(piece.item, nudgedRange(piece.item, mode, minutes))
                          }
                        />
                      ))}
                      {previewOn(row)}
                    </div>
                    {row === rowDays.length - 1 && <HourAxis />}
                  </div>
                </section>
              );
            })}
          </fieldset>
        </div>
      )}
      {confirm && (
        <AlertModal
          open
          title={t("scheduleCalendarConfirmTitle")}
          description={t("scheduleCalendarConfirmDescription")}
          cancelLabel={t("cancel")}
          confirmLabel={t("scheduleCalendarConfirm")}
          onOpenChange={(open) => {
            if (open) return;
            setConfirm(null);
            setRefocus({ id: confirm.item.id });
          }}
          onConfirm={() => {
            const { item, range } = confirm;
            setConfirm(null);
            setRefocus({ id: item.id });
            void save(item, range);
          }}
        />
      )}
    </div>
  );
}
