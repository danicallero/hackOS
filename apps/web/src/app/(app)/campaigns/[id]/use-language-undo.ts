"use client";

import type { Language } from "@hackos/shared/locale";
import { useCallback, useEffect, useRef } from "react";
import { languageName, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** Undo for the language an editor just removed, gone with the editor or the text it was in. */
export function useLanguageUndo() {
  const { t } = useLocale();
  const shown = useRef<string | null>(null);

  const forget = useCallback(() => {
    if (shown.current !== null) toast.dismiss(shown.current);
    shown.current = null;
  }, []);
  useEffect(() => forget, [forget]);

  function offer(language: Language, undo: () => void) {
    forget();
    shown.current = toast.success(
      t("campaignLanguageRemoved", { language: languageName(language) }),
      { undo },
    );
  }

  return { offer, forget };
}
