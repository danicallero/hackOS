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

const HOUR_PX = 88;
const DAY_END = 24 * 60;

interface Piece {
  slot: SponsorSlot;
  start: number;
  end: number;
}

interface Column {
  location: string | null;
  showsLocation: boolean;
  pieces: Piece[];
}

/** One column per place; slots that still overlap in a place get an extra column. */
function dayColumns(slots: SponsorSlot[], zone: string): Column[] {
  const byPlace = Map.groupBy(slots, (slot) => slot.location);
  return [...byPlace].flatMap(([location, placeSlots]) => {
    const lanes: Piece[][] = [];
    for (const slot of [...placeSlots].sort(
      (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
    )) {
      const start = minuteOfDay(slot.startsAt, zone);
      const rawEnd = minuteOfDay(slot.endsAt, zone);
      const piece = { slot, start, end: rawEnd > start ? rawEnd : DAY_END };
      const lane = lanes.find((pieces) => (pieces.at(-1)?.end ?? 0) <= start);
      if (lane) lane.push(piece);
      else lanes.push([piece]);
    }
    return lanes.map((pieces, index) => ({ location, showsLocation: index === 0, pieces }));
  });
}

/** H68: the edition's slots as a day agenda, a column per place and time running down; free ones can be claimed. */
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
  const selected = slots.find((slot) => slot.id === selectedId && !slot.claimedBy);

  return (
    <div className="space-y-6">
      {[...days].map(([day, daySlots]) => {
        const columns = dayColumns(daySlots, zone);
        const pieces = columns.flatMap((column) => column.pieces);
        const firstHour = Math.floor(Math.min(...pieces.map((p) => p.start)) / 60);
        const lastHour = Math.min(24, Math.ceil(Math.max(...pieces.map((p) => p.end)) / 60));
        const height = (lastHour - firstHour) * HOUR_PX;
        const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i);
        const top = (minute: number) => ((minute - firstHour * 60) / 60) * HOUR_PX;

        return (
          <section key={day} className="space-y-2">
            <h3 className="type-subheading">
              {scheduleDayLabel(dayInstant(day, zone), language, zone)}
            </h3>
            <div className="overflow-x-auto pb-2">
              <div
                className="grid gap-x-2"
                style={{
                  gridTemplateColumns: `2.5rem repeat(${columns.length}, minmax(9rem, 1fr))`,
                }}
              >
                <span />
                {columns.map((column, index) => (
                  <p
                    // biome-ignore lint/suspicious/noArrayIndexKey: columns have no identity beyond their position
                    key={index}
                    className="type-meta text-muted-foreground truncate pb-1.5 font-medium"
                  >
                    {column.showsLocation ? column.location : ""}
                  </p>
                ))}
                <div className="relative" style={{ height }}>
                  {hours.map((hour) => (
                    <span
                      key={hour}
                      className="text-muted-foreground absolute right-0 -translate-y-1/2 text-[0.6875rem] tabular-nums"
                      style={{ top: top(hour * 60) }}
                    >
                      {String(hour).padStart(2, "0")}
                    </span>
                  ))}
                </div>
                {columns.map((column, index) => (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: columns have no identity beyond their position
                    key={index}
                    className="rounded-control bg-muted relative"
                    style={{ height }}
                  >
                    {hours.slice(1, -1).map((hour) => (
                      <span
                        key={hour}
                        aria-hidden="true"
                        className="bg-background pointer-events-none absolute inset-x-0 h-px"
                        style={{ top: top(hour * 60) }}
                      />
                    ))}
                    {column.pieces.map(({ slot, start, end }) => (
                      <SlotBlock
                        key={slot.id}
                        slot={slot}
                        mine={slot.claimedBy?.id === enterpriseId}
                        selected={slot.id === selectedId}
                        style={{ top: top(start) + 2, height: ((end - start) / 60) * HOUR_PX - 4 }}
                        onSelect={() => setSelectedId(slot.id === selectedId ? null : slot.id)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      })}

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
    (slot.content ? resolveScheduleText(slot.content, language).title : null);
  const state = slot.claimedBy ? (mine ? t("slotMine") : t("slotTaken")) : t("slotFree");
  const label = [time, name, slot.location, state].filter(Boolean).join(", ");
  const body = (
    <>
      <span className="block text-xs font-medium tabular-nums">{time}</span>
      {name && <span className="line-clamp-2 block text-sm wrap-anywhere">{name}</span>}
    </>
  );
  const shared = "absolute inset-x-1 overflow-hidden rounded px-2 py-1 text-left leading-tight";

  if (slot.claimedBy) {
    return (
      <div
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
      </div>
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
