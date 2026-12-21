"use client";

import { PublicPage } from "@/app/(public)/public-page";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { useNextSteps } from "@/hooks/use-next-steps";
import { ForYouSection } from "./company-step";
import { ScheduleNowSection, useViewerSchedule } from "./schedule-now-section";

/**
 * Home answers "what now?" first: this person's pending items, then the
 * program's current and next activities, then the event information.
 */
export function EventHome() {
  const next = useNextSteps();
  const schedule = useViewerSchedule();
  const settling = next.loading || (schedule.loading && !schedule.data && !schedule.error);
  return (
    <div className="space-y-(--page-section-gap)">
      {settling ? (
        <SkeletonRegion>
          <SkeletonSection>
            <SkeletonRows rows={2} meta />
          </SkeletonSection>
          <SkeletonSection>
            <SkeletonRows rows={2} meta />
          </SkeletonSection>
        </SkeletonRegion>
      ) : (
        <>
          <ForYouSection next={next} />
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
