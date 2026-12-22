"use client";

import type { Dispatch, SetStateAction } from "react";
import { useFormTranslation } from "@/components/common/translation-review";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { useTextEdits } from "@/hooks/use-text-edits";
import { useLocale } from "@/lib/i18n";
import type { ScheduleInput, ScheduleTranslations } from "@/lib/logistics";
import type { Language } from "@/lib/types";

export const LANGUAGES = ["es", "gl", "en"] as const;

/** H50 */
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

  const read = (language: Language, field: "title" | "description") =>
    (language === accountLanguage ? values[field] : translations[language]?.[field]) ?? "";
  function write(language: Language, field: "title" | "description", value: string) {
    if (language === accountLanguage) setValues((v) => ({ ...v, [field]: value }));
    else
      setTranslations((prev) => ({
        ...prev,
        [language]: { ...prev[language], [field]: value },
      }));
  }
  const edits = useTextEdits();
  const texts = (["title", "description"] as const).map((field) => ({
    key: field,
    label: t(field === "title" ? "titleLabel" : "descriptionLabel"),
    values: { es: read("es", field), gl: read("gl", field), en: read("en", field) },
    // Entries carry the author's account language, whatever they were written in.
    detectSource: true,
  }));
  const translation = useFormTranslation(
    () => texts,
    (approved) => {
      for (const item of approved)
        write(item.target, item.key as "title" | "description", item.text);
    },
    edits,
  );
  const filled = new Set<Language>(
    LANGUAGES.filter((language) =>
      Boolean(read(language, "title").trim() || read(language, "description").trim()),
    ),
  );
  const languageMenu = (
    <WritingLanguageMenu
      writing={writingLanguage}
      onWriting={setWritingLanguage}
      filled={filled}
      modified={texts.some((text) => edits.of(text).length > 0)}
      onTranslate={translation.available && filled.size > 0 ? translation.open : undefined}
    />
  );

  return {
    title: read(writingLanguage, "title"),
    description: read(writingLanguage, "description"),
    write: (field: "title" | "description", value: string) => {
      edits.mark(field, writingLanguage, read(writingLanguage, field), value);
      write(writingLanguage, field, value);
    },
    languageMenu: (
      <>
        {languageMenu}
        {translation.panel}
      </>
    ),
  };
}
