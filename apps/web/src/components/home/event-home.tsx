"use client";

import { PublicPage } from "@/app/(public)/public-page";
import { Spinner } from "@/components/common/spinner";
import { useNextSteps } from "@/hooks/use-next-steps";
import { useLocale } from "@/lib/i18n";
import { NextStepsSection } from "./next-steps-section";
import { ScheduleNowSection, useViewerSchedule } from "./schedule-now-section";

/**
 * Home answers "what now?" first: this person's pending items, then the
 * program's current and next activities, then the event information.
 */
export function EventHome() {
  const { t } = useLocale();
  const next = useNextSteps();
  const schedule = useViewerSchedule();
  const settling = next.loading || (schedule.loading && !schedule.data && !schedule.error);
  return (
    <div className="space-y-8">
      {settling ? (
        <div className="grid py-24" role="status" aria-busy="true">
          <Spinner className="mx-auto size-7" />
          <span className="sr-only">{t("loading")}</span>
        </div>
      ) : (
        <>
          <NextStepsSection next={next} />
          <ScheduleNowSection schedule={schedule} />
        </>
      )}
      {/* Mounted from the start so its reads run in parallel, shown once nothing can push it down. */}
      <div hidden={settling}>
        <PublicPage embedded />
      </div>
    </div>
  );
}
