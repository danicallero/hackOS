"use client";

import { moveScheduleText, writtenLanguages } from "@hackos/shared/schedule-form";
import { filledLanguages } from "@hackos/shared/translation";
import type { Dispatch, SetStateAction } from "react";
import { useFormTranslation } from "@/components/common/translation-review";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { useTextEdits } from "@/hooks/use-text-edits";
import { useLocale } from "@/lib/i18n";
import type { ScheduleInput, ScheduleTranslations } from "@/lib/logistics";
import { canTranslateTexts } from "@/lib/translations";
import type { Language } from "@/lib/types";

const FIELD_LABELS = {
  title: "titleLabel",
  description: "descriptionLabel",
  location: "locationLabel",
} as const;
type ContentField = keyof typeof FIELD_LABELS;
const FIELDS = ["title", "location", "description"] as const satisfies ContentField[];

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
  const { t } = useLocale();
  const { titleLanguage } = values;

  const read = (language: Language, field: ContentField) =>
    (field === "location"
      ? values.locationI18n[language]
      : language === titleLanguage
        ? values[field]
        : translations[language]?.[field]) ?? "";
  function write(language: Language, field: ContentField, value: string) {
    if (field === "location")
      setValues((v) => ({ ...v, locationI18n: { ...v.locationI18n, [language]: value } }));
    else if (language === titleLanguage) setValues((v) => ({ ...v, [field]: value }));
    else
      setTranslations((prev) => ({
        ...prev,
        [language]: { ...prev[language], [field]: value },
      }));
  }
  const edits = useTextEdits();
  const textOf = (field: ContentField) => ({
    key: field,
    label: t(FIELD_LABELS[field]),
    values: { es: read("es", field), gl: read("gl", field), en: read("en", field) },
    // Entries from released apps carry the account's language, whatever they were written in.
    detectSource: true,
  });
  const texts = FIELDS.map(textOf);
  const translation = useFormTranslation(
    () => texts,
    (approved) => {
      for (const item of approved) write(item.target, item.key as ContentField, item.text);
    },
    edits,
    { keepsWritten: true },
  );
  const form = { values, translations };
  const written = new Set(writtenLanguages(form));
  function move(to: Language) {
    const moved = moveScheduleText(form, writingLanguage, to);
    setValues(moved.values);
    setTranslations(moved.translations);
    edits.clear(["title", "description"]);
    setWritingLanguage(to);
  }
  const languageMenu = (text: (typeof texts)[number]) => (
    <WritingLanguageMenu
      field={text.label}
      writing={writingLanguage}
      onWriting={setWritingLanguage}
      filled={new Set(filledLanguages(text.values))}
      move={{ written, onMove: move }}
      modified={edits.of(text).length > 0}
      translateLabel={t("translateAll")}
      onTranslate={translation.available && canTranslateTexts(texts) ? translation.open : undefined}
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
    languageMenu: (field: ContentField) => languageMenu(textOf(field)),
    translationPanel: translation.panel,
  };
}
