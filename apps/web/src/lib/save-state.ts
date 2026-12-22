import type { Translate } from "@/lib/i18n";

// H29: one save owner per scope.
export type SaveState = "saved" | "saving" | "unsaved" | "error";

export function saveStateLabel(state: SaveState, t: Translate): string {
  return {
    saved: t("saved"),
    saving: t("saveStateSaving"),
    unsaved: t("unsavedChanges"),
    error: t("saveStateError"),
  }[state];
}
