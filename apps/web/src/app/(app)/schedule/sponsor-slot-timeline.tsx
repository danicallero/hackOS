"use client";

import { resolveScheduleText } from "@hackos/shared/localized-text";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import type { SponsorReference, SponsorSlot } from "@/lib/sponsor-slots";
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

interface Band {
  reference: SponsorReference;
  start: number;
  end: number;
}

const endMinute = (start: number, endsAt: string, zone: string) => {
  const end = minuteOfDay(endsAt, zone);
  return end > start ? end : DAY_END;
};

/**
 * Slots that overlap in time never share a place, whether or not the place is
 * decided yet, so each concurrent slot gets its own column.
 */
function dayLanes(slots: SponsorSlot[], zone: string): Piece[][] {
  const lanes: Piece[][] = [];
  for (const slot of slots) {
    const start = minuteOfDay(slot.startsAt, zone);
    const piece = { slot, start, end: endMinute(start, slot.endsAt, zone) };
    const lane = lanes.find((pieces) => (pieces.at(-1)?.end ?? 0) <= start);
    if (lane) lane.push(piece);
    else lanes.push([piece]);
  }
  return lanes;
}

/** H68: the edition's slots as a day agenda, time running down; free ones can be claimed. */
export function SponsorSlotTimeline({
  slots,
  references,
  enterpriseId,
  canClaim,
  claiming,
  onClaim,
}: {
  slots: SponsorSlot[];
  references: SponsorReference[];
  enterpriseId: number;
  canClaim: boolean;
  claiming: number | null;
  onClaim: (slot: SponsorSlot) => void;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [onlyFree, setOnlyFree] = useState(false);

  const free = slots.filter((slot) => !slot.claimedBy);
  const shown = onlyFree ? free : slots;
  const byStart = (a: { startsAt: string }, b: { startsAt: string }) =>
    Date.parse(a.startsAt) - Date.parse(b.startsAt);
  const days = Map.groupBy([...shown].sort(byStart), (slot) => eventDay(slot.startsAt, zone));
  const referencesByDay = Map.groupBy(references, (ref) => eventDay(ref.startsAt, zone));
  const selected = free.find((slot) => slot.id === selectedId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="type-label tabular-nums">{t("slotsFreeCount", { count: free.length })}</p>
        <div className="flex items-center gap-2">
          <Label htmlFor="only-free-slots" className="font-normal">
            {t("slotsOnlyFree")}
          </Label>
          <Switch id="only-free-slots" checked={onlyFree} onCheckedChange={setOnlyFree} />
        </div>
      </div>

      {[...days].map(([day, daySlots]) => {
        const lanes = dayLanes(daySlots, zone);
        const bands: Band[] = (referencesByDay.get(day) ?? []).map((reference) => {
          const start = minuteOfDay(reference.startsAt, zone);
          return { reference, start, end: endMinute(start, reference.endsAt, zone) };
        });
        const spans = [...lanes.flat(), ...bands];
        const firstHour = Math.floor(Math.min(...spans.map((p) => p.start)) / 60);
        const lastHour = Math.min(24, Math.ceil(Math.max(...spans.map((p) => p.end)) / 60));
        const height = (lastHour - firstHour) * HOUR_PX;
        const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i);
        const top = (minute: number) => ((minute - firstHour * 60) / 60) * HOUR_PX;

        return (
          <section key={day} className="space-y-2">
            <h3 className="type-subheading">
              {scheduleDayLabel(dayInstant(day, zone), language, zone)}
            </h3>
            <div className="overflow-x-auto pt-2 pb-2">
              <div className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2">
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
                <div className="rounded-control bg-muted relative" style={{ height }}>
                  {hours.slice(1, -1).map((hour) => (
                    <span
                      key={hour}
                      aria-hidden="true"
                      className="bg-background pointer-events-none absolute inset-x-0 h-px"
                      style={{ top: top(hour * 60) }}
                    />
                  ))}
                  <div
                    className="absolute inset-1 grid gap-1"
                    style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(9rem, 1fr))` }}
                  >
                    {lanes.map((lane) => (
                      <div key={lane[0]?.slot.id} className="relative">
                        {lane.map(({ slot, start, end }) => (
                          <SlotBlock
                            key={slot.id}
                            slot={slot}
                            mine={slot.claimedBy?.id === enterpriseId}
                            selected={slot.id === selectedId}
                            style={{
                              top: top(start),
                              height: ((end - start) / 60) * HOUR_PX - 2,
                            }}
                            onSelect={() => setSelectedId(slot.id === selectedId ? null : slot.id)}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                  {bands.map(({ reference, start, end }) => (
                    <ReferenceBand
                      key={reference.id}
                      reference={reference}
                      style={{ top: top(start), height: ((end - start) / 60) * HOUR_PX }}
                    />
                  ))}
                </div>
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

      {!canClaim && free.length > 0 && (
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

/** Context staff chose to show, such as a meal: it spans every lane and cannot be claimed. */
function ReferenceBand({
  reference,
  style,
}: {
  reference: SponsorReference;
  style: React.CSSProperties;
}) {
  const { language } = useLocale();
  const time = `${scheduleTimeOfDay(reference.startsAt, language)}–${scheduleTimeOfDay(reference.endsAt, language)}`;
  const title = resolveScheduleText(reference, language).title;
  return (
    <div
      role="img"
      aria-label={`${time}, ${title}`}
      className="border-foreground/30 pointer-events-none absolute inset-x-0 border-y border-dashed bg-[repeating-linear-gradient(135deg,transparent_0_6px,color-mix(in_oklab,var(--foreground)_7%,transparent)_6px_7px)] px-3 py-1"
      style={style}
    >
      <p className="text-muted-foreground text-xs font-medium tabular-nums">{time}</p>
      <p className="bg-muted/80 inline-block max-w-full truncate rounded px-1 text-sm font-medium">
        {title}
      </p>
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
      {slot.location && <span className="block truncate text-xs opacity-80">{slot.location}</span>}
    </>
  );
  const shared = "absolute inset-x-0 overflow-hidden rounded px-2 py-1 text-left leading-tight";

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
