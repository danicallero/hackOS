"use client";

import { useCallback } from "react";
import { api } from "@/lib/api";
import { translateMessage, useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { showErrorToast } from "@/lib/toast";
import type { Language } from "@/lib/types";

// One queue for every switcher: an earlier choice must not reach the account after a later one.
let lastChoice = 0;
let saving: Promise<void> = Promise.resolve();

/**
 * H7, H50: the language a person picks. Signed in it belongs to the account, which decides the
 * language on the next load, so the choice is shown at once and saved there.
 */
export function useLanguageChoice() {
  const { language, setLanguage } = useLocale();
  const { me, refresh } = useSessionContext();
  const signedIn = me !== null;

  const chooseLanguage = useCallback(
    (next: Language) => {
      setLanguage(next);
      if (!signedIn) return;
      lastChoice += 1;
      const choice = lastChoice;
      const save = async () => {
        await api.patch("/api/me", { language: next });
        if (choice === lastChoice) await refresh({ fresh: true });
      };
      saving = saving.then(async () => {
        if (choice !== lastChoice) return;
        try {
          await save();
        } catch (error) {
          showErrorToast(error, translateMessage(next, "couldNotSaveLanguage"), {
            compactTitle: translateMessage(next, "language"),
            retry: {
              ready: () => choice === lastChoice,
              run: save,
              loading: translateMessage(next, "saveStateSaving"),
              success: translateMessage(next, "saved"),
            },
          });
        }
      });
    },
    [setLanguage, signedIn, refresh],
  );

  return { language, chooseLanguage };
}
