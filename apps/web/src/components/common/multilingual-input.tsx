"use client";

import { LOCALES } from "@hackos/shared/application-form";
import type { I18nText } from "@hackos/shared/questions";
import { useId, useState } from "react";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { useTextTranslation } from "@/components/common/translation-review";
import { languageLabel, WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";

export function MultilingualInput({
  label,
  hideLabel = false,
  value,
  onChange,
  initialLanguage,
  textarea,
  hint,
  id: providedId,
  disabled,
  required,
  maxLength,
  placeholder,
  autoFocus,
  errorId,
}: {
  label: string;
  /** Only where a table header already names the field: the language menu moves inside it. */
  hideLabel?: boolean;
  id?: string;
  autoFocus?: boolean;
  /** The element that explains why the text is invalid. */
  errorId?: string;
  disabled?: boolean;
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
  hint?: React.ReactNode;
  value: I18nText;
  onChange: (value: I18nText) => void;
  /** Otherwise the interface language, or the first one that has text. */
  initialLanguage?: Language;
  textarea?: boolean;
}) {
  const { t, language } = useLocale();
  const generatedId = useId();
  const id = providedId ?? generatedId;
  const [writingLanguage, setWritingLanguage] = useState<Language>(() => {
    if (initialLanguage) return initialLanguage;
    if (value[language].trim()) return language;
    return LOCALES.find((locale) => value[locale].trim()) ?? language;
  });
  const translation = useTextTranslation({ label, value, onChange });
  const Control = textarea ? Textarea : Input;
  const counted = textarea ? maxLength : undefined;
  const tooLong = counted !== undefined && overLimit(value[writingLanguage], counted);
  const menu = (
    <WritingLanguageMenu
      field={label}
      size={hideLabel ? "xs" : undefined}
      flush={hideLabel ? undefined : "end"}
      writing={writingLanguage}
      onWriting={setWritingLanguage}
      filled={new Set(LOCALES.filter((locale) => Boolean(value[locale].trim())))}
      disabled={disabled}
      {...translation.menuProps}
    />
  );
  const control = (
    <Control
      value={value[writingLanguage]}
      id={id}
      lang={writingLanguage}
      disabled={disabled}
      required={required}
      maxLength={textarea ? undefined : maxLength}
      placeholder={placeholder}
      autoFocus={autoFocus}
      aria-invalid={errorId || tooLong ? true : undefined}
      aria-describedby={
        [errorId, counted !== undefined && `${id}-count`].filter(Boolean).join(" ") || undefined
      }
      aria-label={`${label} — ${languageLabel(writingLanguage, t)}`}
      onChange={(event) => translation.write(writingLanguage, event.target.value)}
      className={hideLabel ? "pr-28" : undefined}
    />
  );
  if (hideLabel)
    return (
      <div className="relative w-full">
        {control}
        <div className={cn("absolute right-1", textarea ? "top-1" : "top-1/2 -translate-y-1/2")}>
          {menu}
        </div>
        {translation.panel}
      </div>
    );
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <Label htmlFor={id} required={required}>
            {label}
          </Label>
          {hint}
        </div>
        {/* The button is taller than the label; it must not push the field away. */}
        <div className="-my-2 flex items-center">{menu}</div>
      </div>
      {control}
      {counted !== undefined && (
        <CharacterCount id={`${id}-count`} value={value[writingLanguage]} max={counted} />
      )}
      {translation.panel}
    </div>
  );
}
