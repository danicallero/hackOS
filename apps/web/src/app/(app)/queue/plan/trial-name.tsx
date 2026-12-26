"use client";

import { useId, useState } from "react";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n";

export interface TrialNaming {
  rename: (id: number, name: string) => void;
  isNameTaken: (id: number, name: string) => boolean;
}

/** The name of a trial queue or room. One that is empty or already used is not saved. */
export function TrialName({
  id,
  name,
  bare,
  disabled,
  naming,
}: {
  id: number;
  name: string;
  /** Next to what names it, so the label is only heard. */
  bare?: boolean;
  disabled?: boolean;
  naming: TrialNaming;
}) {
  const { t } = useLocale();
  const field = useId();
  const [text, setText] = useState(name);
  const taken = naming.isNameTaken(id, text);
  return (
    <div className="min-w-0 flex-1 space-y-2">
      <Label htmlFor={field} className={bare ? "sr-only" : undefined}>
        {bare ? t("judgingPlanNameOf", { name }) : t("name")}
      </Label>
      <Input
        id={field}
        maxLength={120}
        value={text}
        disabled={disabled}
        aria-invalid={taken || undefined}
        aria-describedby={taken ? `${field}-error` : undefined}
        onChange={(event) => {
          setText(event.target.value);
          const next = event.target.value.trim();
          if (next && !naming.isNameTaken(id, next)) naming.rename(id, next);
        }}
        onBlur={() => setText(name)}
      />
      {taken && <FieldError id={`${field}-error`}>{t("judgingPlanNameTaken")}</FieldError>}
    </div>
  );
}
