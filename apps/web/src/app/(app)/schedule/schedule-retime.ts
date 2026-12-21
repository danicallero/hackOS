"use client";

import { apiErrorText } from "@/lib/api-error-text";
import type { Translate } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem } from "@/lib/logistics";
import { toast } from "@/lib/toast";

const UNDO_MS = 6_000;

export function retimed(before: PublicScheduleItem, after: { startsAt: string; endsAt: string }) {
  return (
    Date.parse(before.startsAt) !== Date.parse(after.startsAt) ||
    Date.parse(before.endsAt) !== Date.parse(after.endsAt)
  );
}

/**
 * H59: attendees see a published activity's new time at once, so the change is
 * confirmed afterwards with an Undo that writes the previous time back.
 */
export function offerRetimeUndo(
  t: Translate,
  before: PublicScheduleItem,
  onRestored: (item: PublicScheduleItem) => void,
) {
  toast.success(t("schedulePublishedTimeChanged"), {
    compactTitle: t("toastMoveActivity"),
    duration: UNDO_MS,
    position: "bottom-center",
    action: {
      label: t("undo"),
      onClick: () => {
        logisticsApi
          .updateSchedule(before.id, { startsAt: before.startsAt, endsAt: before.endsAt })
          .then(onRestored, (err) =>
            toast.error(
              apiErrorText(err, t, t("couldNotMoveScheduleItem")),
              t("toastMoveActivity"),
            ),
          );
      },
    },
  });
}
