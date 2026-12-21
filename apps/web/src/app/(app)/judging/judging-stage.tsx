"use client";

import Link from "next/link";
import { EmptyState } from "@/components/common/empty-state";
import { LaneSection } from "@/components/common/live-bar";
import { Button } from "@/components/ui/button";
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
        <div data-enter className="space-y-3 py-3">
          <p className="text-sm">{t("noTeamsLeftToEvaluate")}</p>
          {canViewResults && (
            <Button asChild variant="outline">
              <Link href="/projects">{t("reviewsOverview")}</Link>
            </Button>
          )}
        </div>
      </LaneSection>
    );
  return (
    <LaneSection title={t("judgingInRoom")}>
      <div data-enter>
        <EmptyState
          inline
          art={isPaused ? "clock" : "people"}
          title={t(isPaused ? "roomIsPaused" : "judgingNobodyInRoom")}
        />
      </div>
    </LaneSection>
  );
}
