"use client";

import { useId } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import { FieldError } from "@/components/ui/field-error";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import { lastScheduleDay } from "@/lib/campaign-schedule";
import { toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";

/** On the event's clock, like every other time (H45, H47). */
export function ScheduleField({
  value,
  onChange,
  problem,
  note,
  hint,
}: {
  value: string;
  onChange: (value: string) => void;
  problem: string | null;
  note: string | null;
  hint?: string;
}) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id} required>
        {t("campaignScheduleAt")}
      </Label>
      <DateTimeInput
        id={id}
        aria-required
        aria-invalid={problem !== null}
        aria-describedby={`${id}-status`}
        value={value}
        onChange={onChange}
        min={toDatetimeLocal(new Date().toISOString())}
        max={toDatetimeLocal(lastScheduleDay().toISOString())}
      />
      {problem ? (
        <FieldError id={`${id}-status`}>{problem}</FieldError>
      ) : (
        (note ?? hint) && <Hint id={`${id}-status`}>{note ?? hint}</Hint>
      )}
    </div>
  );
}
