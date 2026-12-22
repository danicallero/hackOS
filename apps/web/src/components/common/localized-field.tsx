"use client";

import { useState } from "react";
import { useTextTranslation } from "@/components/common/translation-review";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";

const LANGUAGES = ["es", "gl", "en"] as const satisfies readonly Language[];

export type LocalizedValue = Record<Language, string>;

/**
 * The language picker sits in the field's corner so it stays one control and never grows a tab
 * strip.
 */
export function LocalizedField({
  id,
  label,
  value,
  onChange,
  multiline = false,
  initialLanguage = "es",
  placeholder,
  disabled,
  invalid,
  className,
  ...props
}: {
  id?: string;
  /** Names the text in the translation panel; the visible label stays with the form. */
  label: string;
  value: LocalizedValue;
  onChange: (value: LocalizedValue) => void;
  multiline?: boolean;
  initialLanguage?: Language;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
} & Pick<
  React.ComponentProps<"input">,
  "maxLength" | "required" | "aria-describedby" | "aria-label" | "autoFocus"
>) {
  const [writing, setWriting] = useState<Language>(initialLanguage);
  const translation = useTextTranslation({ label, value, onChange });
  const filled = new Set(LANGUAGES.filter((language) => value[language].trim() !== ""));
  const shared = {
    id,
    value: value[writing],
    placeholder,
    disabled,
    "aria-invalid": invalid || undefined,
    lang: writing,
    ...props,
  };
  const set = (text: string) => onChange({ ...value, [writing]: text });
  return (
    <div className={cn("relative w-full", className)}>
      {multiline ? (
        <Textarea {...shared} onChange={(event) => set(event.target.value)} className="pr-20" />
      ) : (
        <Input {...shared} onChange={(event) => set(event.target.value)} className="pr-20" />
      )}
      <div className={cn("absolute right-1", multiline ? "top-1" : "top-1/2 -translate-y-1/2")}>
        <WritingLanguageMenu
          size="xs"
          writing={writing}
          onWriting={setWriting}
          filled={filled}
          disabled={disabled}
          {...translation.menuProps}
        />
      </div>
      {translation.panel}
    </div>
  );
}
