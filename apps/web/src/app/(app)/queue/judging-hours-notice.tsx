"use client";

import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/link-button";
import { useNow } from "@/hooks/use-now";
import { useServerResource } from "@/hooks/use-server-resource";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { getQueueSettings } from "@/lib/queue";

/** H35, H39: outside the judging hours an open room calls nobody by itself. */
export function JudgingHoursNotice({ canEdit }: { canEdit: boolean }) {
  const { t, language } = useLocale();
  const { data } = useServerResource(["queue-settings"], getQueueSettings);
  const now = useNow(30_000);
  if (!data) return null;
  const { schedule_start_at: start, schedule_end_at: end } = data;
  const early = start !== null && Date.parse(start) > now;
  const late = end !== null && Date.parse(end) <= now;
  const at = early ? start : late ? end : null;
  if (at === null) return null;
  return (
    <Alert
      variant="warning"
      role="status"
      action={
        canEdit && (
          <LinkButton variant="outline" size="xs" href="/settings/event?tab=dates">
            {t("judgingHoursChange")}
          </LinkButton>
        )
      }
    >
      {t(early ? "judgingHoursNotStarted" : "judgingHoursOver", {
        day: formatEventDate(at, language, "dateLong"),
        time: formatEventDate(at, language, "clock"),
      })}
    </Alert>
  );
}
