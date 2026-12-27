"use client";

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
  toggles = false,
  className,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
  min?: number;
  max?: number;
  clearSize?: "xs" | "default";
  /** Pressing the chosen score clears it, where Clear does not fit. */
  toggles?: boolean;
  className?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const { t } = useLocale();
  const scale = Array.from({ length: max - min + 1 }, (_, index) => min + index);
  return (
    <ActionGroup
      role={ariaLabelledBy ? "group" : undefined}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
      className={cn("max-w-full flex-nowrap overflow-x-auto pb-1", className)}
    >
      {scale.map((score) => (
        <Button
          key={score}
          type="button"
          variant={value === score ? "default" : "outline"}
          aria-pressed={value === score}
          className={cn("w-control px-0 text-xs", ariaInvalid && "border-destructive")}
          disabled={disabled}
          onClick={() => onChange(toggles && value === score ? null : score)}
        >
          {score}
        </Button>
      ))}
      {!toggles && (
        <Button
          type="button"
          size={clearSize ?? "default"}
          variant="ghost"
          // Its place is kept, so the first score moves nothing.
          className={cn("text-muted-foreground", value === null && "invisible")}
          disabled={disabled || value === null}
          onClick={(event) => {
            // Focus moves to a score before Clear disables: its stable DOM node keeps outside-event
            // detection working in a dialog's detached composer.
            const selected = event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(
              'button[aria-pressed="true"]',
            );
            selected?.focus();
            onChange(null);
          }}
        >
          {t("clearScore")}
        </Button>
      )}
    </ActionGroup>
  );
}
