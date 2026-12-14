"use client";

import type { Language } from "@hackos/shared/locale";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { StatusDot } from "@/components/common/status-dot";
import { Button } from "@/components/ui/button";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { SponsorReference, SponsorSlot } from "@/lib/sponsor-slots";
import { cn } from "@/lib/utils";
import { scheduleDayKey, scheduleTimeOfDay } from "./schedule-model";

export function hourRange(
  item: { startsAt: string; endsAt: string },
  language: Language,
  timeZone?: string,
) {
  return `${scheduleTimeOfDay(item.startsAt, language, timeZone)}–${scheduleTimeOfDay(item.endsAt, language, timeZone)}`;
}

type Entry = { slot: SponsorSlot } | { reference: SponsorReference };

const itemOf = (entry: Entry) => ("slot" in entry ? entry.slot : entry.reference);

/** H68: every hour for companies, day by day; a free one is booked from its own row. */
export function SponsorHours({
  slots,
  references,
  enterpriseId,
  canBook,
  busy,
  onBook,
}: {
  slots: SponsorSlot[];
  references: SponsorReference[];
  enterpriseId: number;
  canBook: boolean;
  busy: boolean;
  onBook: (slot: SponsorSlot) => void;
}) {
  const { t, language } = useLocale();
  const entries: Entry[] = [
    ...slots.map((slot) => ({ slot })),
    ...references.map((reference) => ({ reference })),
  ].sort((a, b) => Date.parse(itemOf(a).startsAt) - Date.parse(itemOf(b).startsAt));
  const rowName = (entry: Entry) => {
    if ("reference" in entry) return resolveScheduleText(entry.reference, language).title;
    const { claimedBy, content } = entry.slot;
    if (!claimedBy) return t("slotFree");
    if (claimedBy.id !== enterpriseId) return claimedBy.name;
    return content?.activityId
      ? resolveScheduleText(content, language).title
      : t("sponsorTalkUntitled");
  };
  const days = Map.groupBy(entries, (entry) => scheduleDayKey(itemOf(entry).startsAt));

  return (
    <div className="space-y-6">
      {[...days].map(([day, dayEntries]) => (
        <section key={day} aria-labelledby={`hours-${day}`}>
          <h3 id={`hours-${day}`} className="type-subheading border-b pb-2 first-letter:uppercase">
            {formatEventDate(
              itemOf(dayEntries[0] as Entry).startsAt,
              language,
              "weekdayDayMonthLong",
            )}
          </h3>
          <ul className="divide-y divide-border/60">
            {dayEntries.map((entry) => {
              const item = itemOf(entry);
              const slot = "slot" in entry ? entry.slot : null;
              const mine = slot?.claimedBy?.id === enterpriseId;
              const free = slot !== null && !slot.claimedBy;
              const time = hourRange(item, language);
              const name = rowName(entry);
              return (
                <li
                  key={`${slot ? "slot" : "reference"}-${item.id}`}
                  className={cn(
                    "flex min-h-14 items-center gap-4 py-2",
                    !free && !mine && "text-muted-foreground",
                  )}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-x-6 sm:flex-row sm:items-center">
                    <span
                      className={cn(
                        "shrink-0 whitespace-nowrap tabular-nums sm:w-28",
                        (free || mine) && "font-semibold",
                      )}
                    >
                      {time}
                    </span>
                    <span className="min-w-0 text-sm">
                      <span className="block wrap-anywhere">{name}</span>
                      {(item.location || free || mine) && (
                        <span className="text-muted-foreground block wrap-anywhere">
                          {item.location ?? t("sponsorRoomPending")}
                        </span>
                      )}
                    </span>
                  </span>
                  {mine && <StatusDot tone="success">{t("sponsorMine")}</StatusDot>}
                  {slot?.claimedBy && !mine && (
                    <span className="shrink-0 text-sm">{t("slotTaken")}</span>
                  )}
                  {free && canBook && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      aria-label={`${t("sponsorBook")}: ${time}, ${item.location ?? t("sponsorRoomPending")}`}
                      onClick={() => onBook(slot)}
                    >
                      {t("sponsorBook")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
