"use client";

import { ACTIVITY_KINDS, isMealActivityKind } from "@hackos/shared/activity-kinds";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { MarkdownField } from "@/components/common/markdown-field";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type ScheduleInput, type ScheduleTranslations } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { Field } from "./schedule-form-section";

export const LANGUAGES = ["es", "gl", "en"] as const;

/** What the item is: its title and description in any language (H50), and its category. */
export function ScheduleContentSection({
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

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="schedule-title">{t("titleLabel")}</Label>
          {languageMenu}
        </div>
        <Input
          id="schedule-title"
          value={titleValue}
          onChange={(e) => writeField("title", e.target.value)}
          placeholder={t("openingCeremonyPlaceholder")}
          className="h-auto border-0 bg-transparent px-0 py-1 text-2xl font-semibold shadow-none focus-visible:ring-0 md:text-2xl"
        />
      </div>
      <Field id="schedule-type" label={t("colType")}>
        <Select
          value={values.type ?? "activity"}
          onValueChange={(type) =>
            setValues((v) => ({
              ...v,
              type,
              requiresScan: isMealActivityKind(type) || v.requiresScan,
            }))
          }
        >
          <SelectTrigger id="schedule-type" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ACTIVITY_KINDS.map((type) => (
              <SelectItem key={type} value={type}>
                {scheduleTypeLabel(type, t)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <MarkdownField
        id="schedule-description"
        label={t("descriptionLabel")}
        action={languageMenu}
        value={descriptionValue}
        onChange={(value) => writeField("description", value)}
        placeholder={t("visibleInPublicAgenda")}
      />
    </div>
  );
}
