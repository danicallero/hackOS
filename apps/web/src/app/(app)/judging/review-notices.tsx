"use client";

// H32, H36

import { Alert, AlertAction } from "@/components/ui/alert";
import { useNow } from "@/hooks/use-now";
import { useLocale } from "@/lib/i18n";
import { preparationElapsedSeconds } from "@/lib/judging-workspace";
import type { QueueEntry } from "@/lib/queue";
import { entryLabel } from "./helpers";

/** Quiet while the team sets up; a warning once the judge scores or the preparation runs out. */
export function NotStartedNotice({
  entry,
  answered,
  preparationSeconds,
  starting,
  onStart,
}: {
  entry: QueueEntry;
  answered: boolean;
  preparationSeconds: number | null;
  starting: boolean;
  onStart: () => void;
}) {
  const { t } = useLocale();
  const now = useNow(1000);
  const prepared = preparationElapsedSeconds(entry.room_entered_at ?? null, null, now);
  const late = prepared != null && preparationSeconds != null && prepared > preparationSeconds;
  const urgent = answered || late;
  return (
    <Alert
      variant={urgent ? "warning" : "default"}
      data-quiet={urgent ? undefined : true}
      action={
        <AlertAction loading={starting} onClick={onStart}>
          {t("startPresentation")}
        </AlertAction>
      }
    >
      {t("submitReviewNotStarted")}
    </Alert>
  );
}

/** Another team came in while this evaluation was still open. */
export function OtherTeamInRoomNotice({
  entry,
  onOpen,
}: {
  entry: QueueEntry;
  onOpen: () => void;
}) {
  const { t } = useLocale();
  return (
    <Alert
      variant="warning"
      action={<AlertAction onClick={onOpen}>{t("goToTeamEvaluation")}</AlertAction>}
    >
      {t("otherTeamInRoom", { team: entryLabel(entry, t) })}
    </Alert>
  );
}
