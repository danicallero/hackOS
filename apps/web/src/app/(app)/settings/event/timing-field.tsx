"use client";

// H34, H38, H45: the value is null while empty or out of range, which makes the section unsaveable.

import { useState } from "react";
import { FieldRow } from "@/components/common/form-rows";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/i18n";

function parseTiming(raw: string, min: number, max: number): number | null {
  if (raw === "") return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

export function TimingField({
  id,
  label,
  hint,
  value,
  defaultValue,
  min,
  max,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: number | null;
  defaultValue?: number;
  min: number;
  max: number;
  onChange: (value: number | null) => void;
}) {
  const { t } = useLocale();
  const invalid = value === null;
  // Keeps the typed text so an out-of-range entry stays visible beside its error.
  const [text, setText] = useState(String(value ?? ""));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value !== null && String(value) !== text) setText(String(value));
  }
  return (
    <FieldRow
      id={id}
      label={label}
      required
      hint={hint}
      error={invalid ? t("timingRangeError", { min, max }) : undefined}
    >
      {defaultValue !== undefined && value !== defaultValue && (
        <Button type="button" variant="outline" onClick={() => onChange(defaultValue)}>
          {t("liveActivitiesLeadReset", { minutes: defaultValue })}
        </Button>
      )}
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        className="w-24"
        value={text}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : hint ? `${id}-hint` : undefined}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseTiming(e.target.value, min, max));
        }}
      />
    </FieldRow>
  );
}
