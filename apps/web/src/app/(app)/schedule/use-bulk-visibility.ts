import { useState } from "react";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem } from "@/lib/logistics";
import { showErrorToast, toast } from "@/lib/toast";

type Visibility = "shown" | "hidden";

/** H48: shows or hides the selected activities, with Undo when nothing would be lost. */
export function useBulkVisibility({
  items,
  selectedIds,
  load,
  setBusy,
}: {
  items: PublicScheduleItem[] | null;
  selectedIds: Set<number>;
  load: () => void;
  setBusy: (busy: boolean) => void;
}) {
  const { t } = useLocale();
  const [changing, setChanging] = useState<Visibility | null>(null);

  async function restoreVisibility(ids: number[], visibility: Visibility) {
    try {
      await logisticsApi.setScheduleVisibility(ids, visibility);
      load();
    } catch (err) {
      showErrorToast(err, t("toastActivityVisibility"));
    }
  }

  async function bulkVisibility(visibility: Visibility) {
    if (selectedIds.size === 0) return;
    setBusy(true);
    setChanging(visibility);
    try {
      await logisticsApi.setScheduleVisibility([...selectedIds], visibility);
      const selected = (items ?? []).filter((item) => selectedIds.has(item.id));
      const changed = selected.filter((item) => item.visibility !== visibility);
      // Hiding can clear a publication time, which this call cannot give back.
      const reversible = changed.length > 0 && selected.every((item) => !item.publishAt);
      toast.success(visibility === "shown" ? t("itemsShown") : t("itemsHidden"), {
        compactTitle: t("toastActivityVisibility"),
        undo: reversible
          ? () =>
              void restoreVisibility(
                changed.map((item) => item.id),
                visibility === "shown" ? "hidden" : "shown",
              )
          : undefined,
      });
      load();
    } catch (err) {
      toast.error(
        apiErrorText(err, t, t("couldNotUpdateVisibility")),
        t("toastActivityVisibility"),
      );
    } finally {
      setBusy(false);
      setChanging(null);
    }
  }

  return { changing, bulkVisibility };
}
