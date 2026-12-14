"use client";

import { resolveScheduleText } from "@hackos/shared/localized-text";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import type { SponsorSlot } from "@/lib/sponsor-slots";
import { cn } from "@/lib/utils";
import { dayInstant, eventDay, minuteOfDay } from "../help-desk/schedule";
import { scheduleDayLabel, scheduleTimeOfDay } from "./schedule-model";

const LANE_PX = 48;
const DAY_END = 24 * 60;

interface Piece {
  slot: SponsorSlot;
  start: number;
  end: number;
  lane: number;
}

/** Overlapping slots take separate lanes so concurrency reads at a glance. */
function laneDay(slots: SponsorSlot[], zone: string): Piece[] {
  const laneEnds: number[] = [];
  return [...slots]
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .map((slot) => {
      const start = minuteOfDay(slot.startsAt, zone);
      const rawEnd = minuteOfDay(slot.endsAt, zone);
      const end = rawEnd > start ? rawEnd : DAY_END;
      let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = end;
      return { slot, start, end, lane };
    });
}

/** H68: every slot of the edition on a day-by-day time axis; free ones can be claimed. */
export function SponsorSlotTimeline({
  slots,
  enterpriseId,
  canClaim,
  claiming,
  onClaim,
}: {
  slots: SponsorSlot[];
  enterpriseId: number;
  canClaim: boolean;
  claiming: number | null;
  onClaim: (slot: SponsorSlot) => void;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const days = Map.groupBy(
    [...slots].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
    (slot) => eventDay(slot.startsAt, zone),
  );
  const pieces = [...days].map(([day, daySlots]) => ({ day, pieces: laneDay(daySlots, zone) }));
  const all = pieces.flatMap((entry) => entry.pieces);
  const firstHour = Math.floor(Math.min(...all.map((p) => p.start)) / 60);
  const lastHour = Math.min(24, Math.ceil(Math.max(...all.map((p) => p.end)) / 60));
  const from = firstHour * 60;
  const span = Math.max(60, lastHour * 60 - from);
  const step = lastHour - firstHour > 12 ? 2 : 1;
  const hours = Array.from(
    { length: Math.floor((lastHour - firstHour) / step) + 1 },
    (_, i) => firstHour + i * step,
  );
  const selected = slots.find((slot) => slot.id === selectedId && !slot.claimedBy);
  const pct = (minute: number) => `${((minute - from) / span) * 100}%`;

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <div className="min-w-[44rem] divide-y border-y">
          {pieces.map(({ day, pieces: dayPieces }) => {
            const lanes = Math.max(...dayPieces.map((piece) => piece.lane)) + 1;
            return (
              <section
                key={day}
                className="grid grid-cols-[9rem_minmax(0,1fr)] items-start gap-4 py-3"
              >
                <h3 className="type-subheading">
                  {scheduleDayLabel(dayInstant(day, zone), language, zone)}
                </h3>
                <div
                  className="rounded-control bg-muted relative w-full"
                  style={{ height: `${lanes * LANE_PX + 8}px` }}
                >
                  {hours.slice(1, -1).map((hour) => (
                    <span
                      key={hour}
                      aria-hidden="true"
                      className="bg-background pointer-events-none absolute inset-y-0 w-px"
                      style={{ left: pct(hour * 60) }}
                    />
                  ))}
                  {dayPieces.map(({ slot, start, end, lane }) => (
                    <SlotBlock
                      key={slot.id}
                      slot={slot}
                      mine={slot.claimedBy?.id === enterpriseId}
                      selected={slot.id === selectedId}
                      style={{
                        left: pct(start),
                        width: `${((end - start) / span) * 100}%`,
                        top: `${lane * LANE_PX + 4}px`,
                        height: `${LANE_PX - 8}px`,
                      }}
                      onSelect={() => setSelectedId(slot.id === selectedId ? null : slot.id)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
          <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-4 py-1">
            <span />
            <div className="text-muted-foreground relative h-4 text-[0.6875rem] tabular-nums">
              {hours.map((hour, index) => (
                <span
                  key={hour}
                  className="absolute top-0"
                  style={{
                    left: pct(hour * 60),
                    transform:
                      index === 0
                        ? undefined
                        : index === hours.length - 1
                          ? "translateX(-100%)"
                          : "translateX(-50%)",
                  }}
                >
                  {String(hour).padStart(2, "0")}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="type-label flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-3 rounded-sm border-2 border-dashed border-chart-1"
          />
          {t("slotFree")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="bg-chart-1 size-3 rounded-sm" />
          {t("slotMine")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="bg-border size-3 rounded-sm" />
          {t("slotTaken")}
        </span>
      </div>

      {!canClaim && slots.some((slot) => !slot.claimedBy) && (
        <p className="text-muted-foreground text-sm">{t("slotLimitReached")}</p>
      )}

      {selected && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
          <div className="min-w-0">
            <p className="font-medium tabular-nums">
              {scheduleDayLabel(selected.startsAt, language)},{" "}
              {scheduleTimeOfDay(selected.startsAt, language)}–
              {scheduleTimeOfDay(selected.endsAt, language)}
            </p>
            <p className="text-muted-foreground text-sm wrap-anywhere">
              {[
                selected.location,
                selected.content && resolveScheduleText(selected.content, language).title,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          </div>
          {canClaim && (
            <Button loading={claiming === selected.id} onClick={() => onClaim(selected)}>
              {t("slotClaim")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function SlotBlock({
  slot,
  mine,
  selected,
  style,
  onSelect,
}: {
  slot: SponsorSlot;
  mine: boolean;
  selected: boolean;
  style: React.CSSProperties;
  onSelect: () => void;
}) {
  const { t, language } = useLocale();
  const time = `${scheduleTimeOfDay(slot.startsAt, language)}–${scheduleTimeOfDay(slot.endsAt, language)}`;
  const name =
    slot.claimedBy?.name ??
    (slot.content ? resolveScheduleText(slot.content, language).title : null) ??
    slot.location;
  const state = slot.claimedBy ? (mine ? t("slotMine") : t("slotTaken")) : t("slotFree");
  const label = [time, name, slot.location, state].filter(Boolean).join(", ");
  const body = (
    <>
      <span className="block truncate text-xs font-medium tabular-nums">{time}</span>
      <span className="block truncate text-xs">{name ?? slot.location}</span>
    </>
  );
  const shared = "absolute overflow-hidden rounded px-2 py-1 text-left leading-tight";

  if (slot.claimedBy) {
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        className={cn(
          shared,
          mine ? "bg-chart-1 text-background" : "bg-border text-muted-foreground",
        )}
        style={style}
      >
        {body}
      </span>
    );
  }
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      title={label}
      onClick={onSelect}
      className={cn(
        shared,
        "bg-background text-foreground cursor-pointer border-2 border-dashed border-chart-1 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring",
        selected && "border-solid bg-accent",
      )}
      style={style}
    >
      {body}
    </button>
  );
}
