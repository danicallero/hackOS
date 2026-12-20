"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

/**
 * The stage while no team is in the room: one line that says why. Every
 * action on the teams waiting sits beside them in the queue column.
 */
export function IdleStage({
  isPaused,
  isFinished,
  canViewResults,
}: {
  isPaused: boolean;
  /** The queue had teams and none is left to evaluate (H40). */
  isFinished: boolean;
  canViewResults: boolean;
}) {
  const { t } = useLocale();
  if (isFinished)
    return (
      <div data-enter className="space-y-3">
        <p className="text-base leading-6 font-semibold">{t("noTeamsLeftToEvaluate")}</p>
        {canViewResults && (
          <Button asChild variant="outline">
            <Link href="/queue/reviews">{t("reviewsOverview")}</Link>
          </Button>
        )}
      </div>
    );
  return (
    <p data-enter className="text-muted-foreground text-base leading-6">
      {t(isPaused ? "roomIsPaused" : "judgingNobodyInRoom")}
    </p>
  );
}
