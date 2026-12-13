"use client";

import { resolveScheduleText } from "@hackos/shared/localized-text";
import { StatusDot } from "@/components/common/status-dot";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import type { SponsorSlot } from "@/lib/sponsor-slots";
import { scheduleDayKey, scheduleDayLabel, scheduleTimeOfDay } from "./schedule-model";

/** H68: the slots the company does not hold, as a day-by-day agenda. */
export function SponsorOpenSlots({
  slots,
  canClaim,
  claiming,
  onClaim,
}: {
  slots: SponsorSlot[];
  canClaim: boolean;
  claiming: number | null;
  onClaim: (slot: SponsorSlot) => void;
}) {
  const { t, language } = useLocale();
  const days = Map.groupBy(slots, (slot) => scheduleDayKey(slot.startsAt));

  return (
    <div className="space-y-5">
      {[...days].map(([day, daySlots]) => (
        <div key={day}>
          <h3 className="type-meta text-muted-foreground border-b pb-1.5 font-medium">
            {scheduleDayLabel(daySlots[0]?.startsAt ?? day, language)}
          </h3>
          <ul className="divide-y divide-border/60">
            {daySlots.map((slot) => {
              const start = scheduleTimeOfDay(slot.startsAt, language);
              const title =
                slot.claimedBy?.name ??
                (slot.content ? resolveScheduleText(slot.content, language).title : "");
              return (
                <li key={slot.id} className="flex min-h-14 items-center gap-3 py-2">
                  <p className="w-14 shrink-0 text-sm tabular-nums">
                    <span className="block font-medium">{start}</span>
                    <span className="text-muted-foreground block">
                      {scheduleTimeOfDay(slot.endsAt, language)}
                    </span>
                  </p>
                  <div className="min-w-0 flex-1">
                    <p
                      className={
                        slot.claimedBy
                          ? "text-muted-foreground wrap-anywhere"
                          : "font-medium wrap-anywhere"
                      }
                    >
                      {title}
                    </p>
                    {slot.location && (
                      <p className="text-muted-foreground text-sm wrap-anywhere">{slot.location}</p>
                    )}
                  </div>
                  {slot.claimedBy ? (
                    <StatusDot tone="neutral">{t("slotTaken")}</StatusDot>
                  ) : canClaim ? (
                    <Button
                      size="sm"
                      aria-label={`${t("slotClaim")}: ${start}, ${title}`}
                      loading={claiming === slot.id}
                      disabled={claiming !== null}
                      onClick={() => onClaim(slot)}
                    >
                      {t("slotClaim")}
                    </Button>
                  ) : (
                    <StatusDot tone="success">{t("slotFree")}</StatusDot>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
