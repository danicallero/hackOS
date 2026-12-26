"use client";
import type { HelpdeskSchedule } from "@hackos/shared/help-desk";
import { Hint } from "@/components/ui/hint";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";

/** H64 */
export function HelpdeskClosedNotice({
  schedule,
  id,
}: {
  schedule: HelpdeskSchedule | null;
  id?: string;
}) {
  const { t, language } = useLocale();
  if (schedule?.open !== false) return null;
  return (
    <Hint id={id}>
      {schedule.nextChangeAt
        ? t("helpDeskClosedOpens", {
            date: formatEventDate(schedule.nextChangeAt, language, "dateTime"),
          })
        : t("helpDeskClosed")}
    </Hint>
  );
}
