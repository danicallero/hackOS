"use client";

import { EmptyState } from "@/components/common/empty-state";
import { LaneSection } from "@/components/common/live-bar";
import { LinkButton } from "@/components/ui/link-button";
import { useLocale } from "@/lib/i18n";

export function IdleStage({
  isPaused,
  isFinished,
  canViewResults,
}: {
  isPaused: boolean;
  /** H40 */
  isFinished: boolean;
  canViewResults: boolean;
}) {
  const { t } = useLocale();
  if (isFinished)
    return (
      <LaneSection title={t("judgingInRoom")}>
        <EmptyState
          inline
          art="done"
          title={t("noTeamsLeftToEvaluate")}
          action={
            canViewResults ? (
              <LinkButton variant="outline" href="/projects">
                {t("reviewsOverview")}
              </LinkButton>
            ) : undefined
          }
        />
      </LaneSection>
    );
  return (
    <LaneSection title={t("judgingInRoom")}>
      <EmptyState
        inline
        art={isPaused ? "clock" : "people"}
        title={t(isPaused ? "roomIsPaused" : "judgingNobodyInRoom")}
      />
    </LaneSection>
  );
}
