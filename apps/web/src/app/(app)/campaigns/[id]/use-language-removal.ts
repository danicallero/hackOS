"use client";

import type { Language } from "@hackos/shared/locale";
import { useEffect, useRef, useState } from "react";
import { languageName, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

interface LanguageDraft<Variant> {
  /** Another value means that the whole text was replaced by another version. */
  epoch: number;
  addLanguage: (language: Language, variant: Variant | undefined) => void;
  removeLanguage: (language: Language) => void;
}

/** Its Undo goes away as soon as it could overwrite something newer. */
export function useRemoveLanguage<Variant>(
  { epoch, addLanguage, removeLanguage }: LanguageDraft<Variant>,
  variants: Partial<Record<Language, Variant>>,
) {
  const { t } = useLocale();
  const [removed, setRemoved] = useState<{ language: Language; epoch: number; toast: string }>();
  const undoToast =
    removed?.epoch === epoch && !variants[removed.language] ? removed.toast : undefined;
  useEffect(() => {
    if (undoToast) return () => toast.dismiss(undoToast);
  }, [undoToast]);

  return (language: Language) => {
    const variant = variants[language];
    removeLanguage(language);
    const id = toast.success(
      t("campaignPieceLanguageRemoved", { language: languageName(language) }),
      { compactTitle: t("remove"), undo: () => addLanguage(language, variant) },
    );
    setRemoved({ language, epoch, toast: id });
  };
}

/** Adding or removing the language takes away the button that was pressed. */
export function useKeptFocus(hasVariant: boolean) {
  const panel = useRef<HTMLDivElement>(null);
  const shown = useRef(hasVariant);
  useEffect(() => {
    if (shown.current === hasVariant) return;
    shown.current = hasVariant;
    if (document.activeElement !== document.body) return;
    panel.current?.querySelector<HTMLElement>("input, textarea, button")?.focus();
  }, [hasVariant]);
  return panel;
}
