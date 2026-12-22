"use client";

import type { Dispatch, SetStateAction } from "react";
import { useFormTranslation } from "@/components/common/translation-review";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { useTextEdits } from "@/hooks/use-text-edits";
import { useLocale } from "@/lib/i18n";
import type { ScheduleInput, ScheduleTranslations } from "@/lib/logistics";
import type { Language } from "@/lib/types";

export const LANGUAGES = ["es", "gl", "en"] as const;

const FIELD_LABELS = {
  title: "titleLabel",
  description: "descriptionLabel",
  location: "locationLabel",
} as const;
type ContentField = keyof typeof FIELD_LABELS;
const FIELDS = Object.keys(FIELD_LABELS) as ContentField[];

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

  const read = (language: Language, field: ContentField) =>
    (field === "location"
      ? values.locationI18n[language]
      : language === accountLanguage
        ? values[field]
        : translations[language]?.[field]) ?? "";
  function write(language: Language, field: ContentField, value: string) {
    if (field === "location")
      setValues((v) => ({ ...v, locationI18n: { ...v.locationI18n, [language]: value } }));
    else if (language === accountLanguage) setValues((v) => ({ ...v, [field]: value }));
    else
      setTranslations((prev) => ({
        ...prev,
        [language]: { ...prev[language], [field]: value },
      }));
  }
  const edits = useTextEdits();
  const texts = FIELDS.map((field) => ({
    key: field,
    label: t(FIELD_LABELS[field]),
    values: { es: read("es", field), gl: read("gl", field), en: read("en", field) },
    // Entries carry the author's account language, whatever they were written in.
    detectSource: true,
  }));
  const translation = useFormTranslation(
    () => texts,
    (approved) => {
      for (const item of approved) write(item.target, item.key as ContentField, item.text);
    },
    edits,
  );
  const filled = new Set<Language>(
    LANGUAGES.filter((language) => FIELDS.some((field) => read(language, field).trim())),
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
    location: read(writingLanguage, "location"),
    write: (field: ContentField, value: string) => {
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
