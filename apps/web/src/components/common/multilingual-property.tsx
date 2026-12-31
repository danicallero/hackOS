"use client";

import type { I18nText } from "@hackos/shared/questions";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { TextProperty } from "@/components/common/property-list";
import { hasI18nText } from "@/lib/application-field-serialize";
import { textForDisplay, trimmedI18n } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";

/** A text with one version per language, all saved together. */
export function MultilingualProperty({
  label,
  value,
  onSave,
  onSaved,
  disabled,
}: {
  label: string;
  value: I18nText;
  onSave: (next: I18nText) => Promise<unknown>;
  /** After a change is saved, to offer the languages it lacks. Undo does not call it. */
  onSaved?: (next: I18nText) => void;
  disabled?: boolean;
}) {
  const { t, language } = useLocale();
  const parse = (text: string | null) => trimmedI18n(JSON.parse(text ?? "{}"));
  return (
    <TextProperty
      label={label}
      required
      disabled={disabled}
      value={JSON.stringify(value)}
      display={textForDisplay(value, language)}
      validate={(next) => (hasI18nText(parse(next)) ? null : t("fieldRequired"))}
      renderField={({ value: draft, onChange, ...field }) => (
        <MultilingualInput
          {...field}
          label={label}
          hideLabel
          autoFocus
          value={JSON.parse(draft)}
          onChange={(next) => onChange(JSON.stringify(next))}
        />
      )}
      onSave={(next) => onSave(parse(next))}
      onSaved={(next) => onSaved?.(parse(next))}
    />
  );
}
