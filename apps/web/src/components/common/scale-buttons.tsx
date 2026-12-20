"use client";

// A row of score buttons, plus a clear button — the judging panel's 0-10
// scale UI (question-field.tsx), extracted so other scorers can reuse the
// same interaction without pulling in judging's own dependency chain.

import { ActionGroup } from "@/components/common/action-group";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function ScaleButtons({
  value,
  onChange,
  disabled,
  min = 0,
  max = 10,
  clearSize,
  className,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
  min?: number;
  max?: number;
  clearSize?: "xs" | "default";
  className?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}) {
  const { t } = useLocale();
  const scale = Array.from({ length: max - min + 1 }, (_, index) => min + index);
  return (
    <ActionGroup
      role={ariaLabelledBy ? "group" : undefined}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      className={cn("max-w-full flex-nowrap overflow-x-auto pb-1", className)}
    >
      {scale.map((score) => (
        <Button
          key={score}
          type="button"
          variant={value === score ? "default" : "outline"}
          aria-pressed={value === score}
          className="w-(--control-height-default) px-0 text-xs font-semibold"
          disabled={disabled}
          onClick={() => onChange(score)}
        >
          {score}
        </Button>
      ))}
      <Button
        type="button"
        size={clearSize ?? "default"}
        variant="ghost"
        disabled={disabled || value === null}
        onClick={(event) => {
          // Keep the composer focus on a permanent score control before
          // disabling Clear. Its DOM node remains stable for outside-event
          // detection in a dialog's detached composer.
          const selected = event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(
            'button[aria-pressed="true"]',
          );
          selected?.focus();
          onChange(null);
        }}
      >
        {t("clear")}
      </Button>
    </ActionGroup>
  );
}
