"use client";

import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type ScheduleInput, type ScheduleTranslations } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";

export const LANGUAGES = ["es", "gl", "en"] as const;

/** The title and description in the language being written (H50). */
export function useScheduleContent({
  values,
  setValues,
  translations,
  setTranslations,
  writingLanguage,
  setWritingLanguage,
}: {
  values: ScheduleInput;
  setValues: Dispatch<SetStateAction<ScheduleInput>>;
  translations: ScheduleTranslations;
  setTranslations: Dispatch<SetStateAction<ScheduleTranslations>>;
  writingLanguage: Language;
  setWritingLanguage: (language: Language) => void;
}) {
  const { t, language: accountLanguage } = useLocale();
  const [translateAvailable, setTranslateAvailable] = useState(false);
  const [translating, setTranslating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    logisticsApi
      .scheduleTranslateAvailability()
      .then((result) => {
        if (!cancelled) setTranslateAvailable(result.available);
      })
      .catch(() => {
        if (!cancelled) setTranslateAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Automatic translation only fills a blank locale: redoing one means clearing it by hand first.
  const blankTargetLanguages = LANGUAGES.filter(
    (language) => language !== accountLanguage && !translations[language]?.title,
  );

  async function autoTranslate() {
    if (blankTargetLanguages.length === 0) return;
    setTranslating(true);
    try {
      const result = await logisticsApi.translateScheduleContent({
        title: values.title,
        description: values.description,
        targetLanguages: blankTargetLanguages,
      });
      setTranslations((prev) => ({ ...prev, ...result }));
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotTranslate")), t("toastTranslate"));
    } finally {
      setTranslating(false);
    }
  }

  const writingOwn = writingLanguage === accountLanguage;
  const titleValue = writingOwn ? values.title : (translations[writingLanguage]?.title ?? "");
  const descriptionValue = writingOwn
    ? (values.description ?? "")
    : (translations[writingLanguage]?.description ?? "");
  function writeField(field: "title" | "description", value: string) {
    if (writingOwn) setValues((v) => ({ ...v, [field]: value }));
    else
      setTranslations((prev) => ({
        ...prev,
        [writingLanguage]: { ...prev[writingLanguage], [field]: value },
      }));
  }
  const filled = new Set<Language>(
    LANGUAGES.filter((language) =>
      language === accountLanguage
        ? Boolean(values.title.trim() || values.description?.trim())
        : Boolean(
            translations[language]?.title?.trim() || translations[language]?.description?.trim(),
          ),
    ),
  );
  const languageMenu = (
    <WritingLanguageMenu
      writing={writingLanguage}
      onWriting={setWritingLanguage}
      filled={filled}
      canTranslate={translateAvailable && blankTargetLanguages.length > 0}
      translating={translating}
      onTranslate={() => void autoTranslate()}
    />
  );

  return {
    title: titleValue,
    description: descriptionValue,
    write: writeField,
    languageMenu,
  };
}
