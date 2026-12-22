"use client";

import { scheduleTypeMeta } from "@hackos/shared/display-labels";
import Link from "next/link";
import { StatusBadge } from "@/components/common/status-badge";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { type PublicScheduleItem, resolveScheduleText } from "@/lib/logistics";
import { SpeakerStack } from "./schedule-links";

/** H47, H49: the next activities, under the day they happen. */
export function LandingSchedule({
  items,
  timezone,
  now,
}: {
  items: PublicScheduleItem[];
  timezone: string;
  now: number;
}) {
  const { t, language } = useLocale();
  const days = new Map<string, PublicScheduleItem[]>();
  for (const item of items) {
    const day = formatEventDate(item.startsAt, language, "weekdayDayMonthLong", timezone);
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return (
    <div className="mt-8 divide-y border-y">
      {[...days].map(([day, activities]) => (
        <div
          key={day}
          className="grid grid-cols-1 pt-4 pb-2 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-4"
        >
          <h3 className="type-section-title py-2 first-letter:uppercase">{day}</h3>
          <ol>
            {activities.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/timetable?activity=${item.id}`}
                  className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-control py-2 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:grid-cols-[3.5rem_minmax(0,1fr)_auto]"
                >
                  <time
                    dateTime={item.startsAt}
                    className="text-muted-foreground leading-6 tabular-nums"
                  >
                    {formatEventDate(item.startsAt, language, "clock24", timezone)}
                  </time>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3">
                      <h4 className="type-section-title wrap-anywhere">
                        {resolveScheduleText(item, language).title}
                      </h4>
                      {Date.parse(item.startsAt) <= now && (
                        <StatusBadge tone="info">{t("happeningNow")}</StatusBadge>
                      )}
                    </div>
                    <SpeakerStack
                      speakers={item.speakers ?? []}
                      guests={item.guestSpeakers}
                      className="mt-2"
                    />
                  </div>
                  <p className="text-muted-foreground col-start-2 text-sm leading-6 sm:col-start-3 sm:text-right">
                    {/* Names, not logos: a navy logo would vanish on the deep band. */}
                    {[
                      scheduleTypeMeta(item.type, t),
                      item.location,
                      ...(item.enterprises ?? []).map((enterprise) => enterprise.name),
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
