"use client";

import { resolveLocation } from "@hackos/shared/localized-text";
import { RowList } from "@/components/common/page-section";
import { RowStatus, StatusBadge } from "@/components/common/status-badge";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { type PublicScheduleItem, resolveScheduleText } from "@/lib/logistics";
import { metaLine } from "@/lib/utils";
import { LandingRow } from "./landing-section";

/** H47, H49 */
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
  return (
    <RowList>
      {items.map((item) => (
        <LandingRow
          key={item.id}
          href={`/timetable?activity=${item.id}`}
          title={resolveScheduleText(item, language).title}
          detail={metaLine([
            formatEventDate(item.startsAt, language, "weekdayDayMonthText", timezone),
            formatEventDate(item.startsAt, language, "clock24", timezone),
            resolveLocation(item, language),
          ])}
          trailing={
            Date.parse(item.startsAt) <= now && (
              <RowStatus>
                <StatusBadge tone="info">{t("happeningNow")}</StatusBadge>
              </RowStatus>
            )
          }
        />
      ))}
    </RowList>
  );
}
