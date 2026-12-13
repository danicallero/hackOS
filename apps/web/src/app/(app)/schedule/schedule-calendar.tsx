"use client";

import { instantToWallClock } from "@hackos/shared/event-time";
import { useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { apiErrorText } from "@/lib/api-error-text";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem } from "@/lib/logistics";
import {
  DAY_MINUTES,
  type DragMode,
  dragged,
  minuteAt,
  SNAP_MINUTES,
  type Span,
} from "@/lib/timeline-geometry";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { dayInstant } from "../help-desk/schedule";
import { HourAxis } from "../help-desk/schedule-view";
import { calendarLanes, dayAt, dayNumber, instantAt, minutesFrom } from "./calendar-model";
import { scheduleDayLabel } from "./schedule-model";

type Range = { startsAt: string; endsAt: string };
type Drag = { mode: DragMode; item?: PublicScheduleItem; anchor: number; at: number };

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
  const tracks = useRef<(HTMLDivElement | null)[]>([]);
  const saving = useRef(false);
  const days = [
    ...items.flatMap((item) => [
      instantToWallClock(item.startsAt, zone).slice(0, 10),
      instantToWallClock(new Date(Date.parse(item.endsAt) - 1).toISOString(), zone).slice(0, 10),
    ]),
    extraDay,
  ]
    .filter(Boolean)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const first = days[0];
  const rowDays = first
    ? Array.from({ length: dayNumber(days[days.length - 1]) - dayNumber(first) + 1 }, (_, index) =>
        dayAt(first, index),
      )
    : [];
  const rows = first ? calendarLanes(items, first, rowDays.length, zone) : [];
  const total = rowDays.length * DAY_MINUTES;
  const spanOf = (item: PublicScheduleItem): Span => ({
    start: minutesFrom(item.startsAt, first, zone),
    end: minutesFrom(item.endsAt, first, zone),
  });
  const preview = (value: Drag): Span =>
    value.mode === "create"
      ? { start: Math.min(value.anchor, value.at), end: Math.max(value.anchor, value.at) }
      : dragged(
          value.mode,
          spanOf(value.item as PublicScheduleItem),
          value.at - value.anchor,
          0,
          total,
        );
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
    setDrag({ mode, item, anchor, at: anchor });
  }
  async function save(item: PublicScheduleItem, range: Range) {
    if (saving.current) return;
    saving.current = true;
    try {
      onUpdate(await logisticsApi.updateSchedule(item.id, range));
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotMoveScheduleItem")), t("toastMoveActivity"));
    } finally {
      saving.current = false;
    }
  }
  function apply(item: PublicScheduleItem, span: Span) {
    if (saving.current) return;
    const current = spanOf(item);
    if (span.start === current.start && span.end === current.end) return;
    const startsAt =
      span.start === current.start ? item.startsAt : instantAt(span.start, first, zone);
    const endsAt = span.end === current.end ? item.endsAt : instantAt(span.end, first, zone);
    if (!startsAt || !endsAt || Date.parse(endsAt) <= Date.parse(startsAt)) {
      toast.error(t("scheduleCalendarInvalidTime"));
      return;
    }
    const range = { startsAt, endsAt };
    if (item.visibility === "shown") setConfirm({ item, range });
    else void save(item, range);
  }
  function finish(event: React.PointerEvent) {
    if (!drag) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    const done = drag;
    setDrag(null);
    const span = preview(done);
    if (done.mode === "create") {
      if (span.end - span.start < SNAP_MINUTES) return;
      const startsAt = instantAt(span.start, first, zone);
      const endsAt = instantAt(span.end, first, zone);
      if (startsAt && endsAt && Date.parse(endsAt) > Date.parse(startsAt))
        onCreate({ startsAt, endsAt });
      else toast.error(t("scheduleCalendarInvalidTime"));
    } else if (done.item) {
      if (done.at === done.anchor) onEdit(done.item);
      else apply(done.item, span);
    }
  }
  return (
    <div className="space-y-4">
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
          <span className="text-muted-foreground text-sm">{t("scheduleCalendarKeyboardHint")}</span>
        </div>
      )}
      {!first ? (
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
              if (drag) setDrag({ ...drag, at: locate(event) });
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
                        "relative w-full rounded-control bg-muted touch-pan-y",
                        canEdit && "cursor-crosshair",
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
                      {pieces.map((piece) => {
                        const start = piece.start;
                        const end = piece.end;
                        if (end <= start) return null;
                        const style = {
                          left: `${(start / DAY_MINUTES) * 100}%`,
                          width: `${((end - start) / DAY_MINUTES) * 100}%`,
                          top: `${piece.lane * 40 + 4}px`,
                          height: "32px",
                        };
                        const label = `${piece.item.title}, ${instantToWallClock(piece.item.startsAt, zone).replace("T", " ")}–${instantToWallClock(piece.item.endsAt, zone).replace("T", " ")}`;
                        if (!canEdit)
                          return (
                            <span
                              key={piece.item.id}
                              className="absolute overflow-hidden rounded bg-chart-1 px-2 text-xs leading-8 font-medium text-background text-ellipsis whitespace-nowrap"
                              style={style}
                              title={label}
                            >
                              <span aria-hidden="true">{piece.item.title}</span>
                              <span className="sr-only">{label}</span>
                            </span>
                          );
                        return (
                          <button
                            key={piece.item.id}
                            type="button"
                            className="absolute cursor-grab touch-none overflow-hidden rounded bg-chart-1 px-2 text-left text-xs font-medium text-background text-ellipsis whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring"
                            style={{
                              ...style,
                              opacity: drag?.item?.id === piece.item.id ? 0.3 : 1,
                            }}
                            onPointerDown={(event) => {
                              if (!canEdit) return;
                              event.stopPropagation();
                              const box = event.currentTarget.getBoundingClientRect();
                              const x = event.clientX - box.left;
                              const edge = Math.min(8, box.width / 3);
                              begin(
                                event,
                                x <= edge && piece.span.start >= row * DAY_MINUTES
                                  ? "start"
                                  : x >= box.width - edge &&
                                      piece.span.end <= (row + 1) * DAY_MINUTES
                                    ? "end"
                                    : "move",
                                piece.item,
                              );
                            }}
                            onClick={(event) => {
                              if (canEdit && event.detail === 0) onEdit(piece.item);
                            }}
                            onKeyDown={(event) => {
                              if (
                                !canEdit ||
                                (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                              )
                                return;
                              event.preventDefault();
                              const mode = event.shiftKey ? "end" : event.altKey ? "start" : "move";
                              apply(
                                piece.item,
                                dragged(
                                  mode,
                                  spanOf(piece.item),
                                  event.key === "ArrowRight" ? SNAP_MINUTES : -SNAP_MINUTES,
                                  0,
                                  total,
                                ),
                              );
                            }}
                            aria-label={label}
                            title={piece.item.title}
                          >
                            {piece.span.start >= row * DAY_MINUTES && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-2 left-0.5 w-0.5 rounded bg-background/70"
                              />
                            )}
                            {piece.span.end <= (row + 1) * DAY_MINUTES && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-2 right-0.5 w-0.5 rounded bg-background/70"
                              />
                            )}
                            {piece.item.title}
                          </button>
                        );
                      })}
                      {drag &&
                        (() => {
                          const span = preview(drag);
                          const start = Math.max(0, span.start - row * DAY_MINUTES);
                          const end = Math.min(DAY_MINUTES, span.end - row * DAY_MINUTES);
                          return end > start ? (
                            <span
                              className="pointer-events-none absolute inset-y-1 rounded bg-chart-1/40 px-2 text-xs font-medium"
                              style={{
                                left: `${(start / DAY_MINUTES) * 100}%`,
                                width: `${((end - start) / DAY_MINUTES) * 100}%`,
                              }}
                            >
                              {drag.item?.title}
                            </span>
                          ) : null;
                        })()}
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
            if (!open) setConfirm(null);
          }}
          onConfirm={() => {
            const { item, range } = confirm;
            setConfirm(null);
            void save(item, range);
          }}
        />
      )}
    </div>
  );
}
