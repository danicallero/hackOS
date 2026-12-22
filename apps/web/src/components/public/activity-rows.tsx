"use client";

import { type LocalizedPlace, resolveLocation } from "@hackos/shared/localized-text";
import { LimitedSection, PageRow } from "@/components/common/page-section";
import { useNow } from "@/hooks/use-now";
import { eventDateFormat } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";

export interface ActivityRowItem extends LocalizedPlace {
  id: number;
  title: string;
  startsAt: string;
  endsAt: string;
}

/** H48: what a person or company takes part in: on or coming first, then what is over. */
export function ActivitySection({
  title,
  activities,
  timeZone,
}: {
  title: string;
  activities: ActivityRowItem[];
  timeZone?: string;
}) {
  const { t, language } = useLocale();
  const now = useNow(30_000);
  if (activities.length === 0) return null;
  const day = eventDateFormat(language, "weekdayDayMonthText", timeZone);
  const clock = eventDateFormat(language, "clock", timeZone);
  const start = (item: ActivityRowItem) => Date.parse(item.startsAt);
  const over = (item: ActivityRowItem) => Date.parse(item.endsAt) <= now;
  const ordered = [
    ...activities.filter((item) => !over(item)).sort((a, b) => start(a) - start(b)),
    ...activities.filter(over).sort((a, b) => start(b) - start(a)),
  ];
  return (
    <LimitedSection title={title}>
      {ordered.map((item) => {
        const live = !over(item) && start(item) <= now;
        const starts = new Date(item.startsAt);
        return (
          <PageRow
            key={item.id}
            href={`/timetable?activity=${item.id}`}
            title={item.title}
            live={live}
            subtitle={[
              live ? t("live") : null,
              day.format(starts),
              clock.format(starts),
              resolveLocation(item, language),
            ]
              .filter(Boolean)
              .join(", ")}
          />
        );
      })}
    </LimitedSection>
  );
}
