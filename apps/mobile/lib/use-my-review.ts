import { randomUUID } from "expo-crypto";
import { useEffect, useRef, useState } from "react";
import { apiErrorText } from "@/lib/api-error-reason";
import { type MyReview, saveMyReview } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";
import { showFailure } from "@/lib/show-failure";

/** How long after the last keystroke the notes save themselves. */
const AUTOSAVE_AFTER_MS = 800;

/** H13. `saved` is what the server holds; it is shown until the person writes something. */
export function useMyReview(responseId: number, saved: MyReview, onSaved: () => void) {
  const { t } = useLocale();
  const [draft, setDraft] = useState<MyReview | null>(null);
  const unsaved = useRef<MyReview | null>(null);
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [editSessionId] = useState(randomUUID);

  async function save() {
    clearTimeout(timer.current);
    if (saving.current) return;
    saving.current = true;
    // One at a time: a slow save must not land over a newer one.
    while (unsaved.current) {
      const review = unsaved.current;
      try {
        await saveMyReview(
          responseId,
          { ...review, notes: review.notes?.trim() || null },
          editSessionId,
        );
      } catch (cause) {
        showFailure(cause, apiErrorText(cause, t, t("couldNotSaveReview")), () => void save());
        break;
      }
      if (unsaved.current === review) {
        unsaved.current = null;
        onSaved();
      }
    }
    saving.current = false;
  }

  const latestSave = useRef(save);
  latestSave.current = save;
  useEffect(() => () => void latestSave.current(), []);

  function edit(change: Partial<MyReview>, wait: number) {
    const next = { ...(unsaved.current ?? draft ?? saved), ...change };
    unsaved.current = next;
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void latestSave.current(), wait);
  }

  return {
    review: draft ?? saved,
    setScore: (score: number | null) => edit({ score }, 0),
    setNotes: (notes: string) => edit({ notes }, AUTOSAVE_AFTER_MS),
  };
}
