import { alert } from "./alert";
import type { useLocale } from "./i18n";

/** HIG Modality: closing a form with unsaved input asks before throwing it away. */
export function confirmDiscard(t: ReturnType<typeof useLocale>["t"], discard: () => void): void {
  alert(t("discardChangesConfirm"), undefined, [
    { text: t("cancel"), style: "cancel" },
    { text: t("discardChanges"), style: "destructive", onPress: discard },
  ]);
}
