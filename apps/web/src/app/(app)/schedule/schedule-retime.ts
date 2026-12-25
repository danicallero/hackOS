"use client";

import { apiErrorText } from "@/lib/api-error-text";
import type { Translate } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem } from "@/lib/logistics";
import { toast } from "@/lib/toast";

export function retimed(before: PublicScheduleItem, after: { startsAt: string; endsAt: string }) {
  return (
    Date.parse(before.startsAt) !== Date.parse(after.startsAt) ||
    Date.parse(before.endsAt) !== Date.parse(after.endsAt)
  );
}

/** H59: attendees see the new time at once, so it is confirmed afterwards with an Undo. */
export function offerRetimeUndo(
  t: Translate,
  before: PublicScheduleItem,
  onRestored: (item: PublicScheduleItem) => void,
) {
  toast.success(t("schedulePublishedTimeChanged"), {
    compactTitle: t("toastMoveActivity"),
    position: "bottom-center",
    undo: () => {
      logisticsApi
        .updateSchedule(before.id, { startsAt: before.startsAt, endsAt: before.endsAt })
        .then(onRestored, (err) =>
          toast.error(apiErrorText(err, t, t("couldNotMoveScheduleItem")), t("toastMoveActivity")),
        );
    },
  });
}
