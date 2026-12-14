"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { CloudArrowUpIcon } from "@phosphor-icons/react/dist/csr/CloudArrowUp";
import { SpinnerGapIcon } from "@phosphor-icons/react/dist/csr/SpinnerGap";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { useSaveMade } from "@/hooks/use-save-made";
import { useLocale } from "@/lib/i18n";
import { type SaveState, saveStateLabel } from "@/lib/save-state";
import { cn } from "@/lib/utils";

/**
 * Icon + label for a save scope's current state. Empty until the first change;
 * the live region stays mounted so screen readers announce what follows. Give it
 * a `key` when one instance serves several records.
 */
export function SaveStatus({
  state,
  className,
  showIcon = true,
}: {
  state: SaveState;
  className?: string;
  showIcon?: boolean;
}) {
  const { t } = useLocale();
  const saveMade = useSaveMade(state);
  const visible = state !== "saved" || saveMade;
  const Icon = {
    saved: CheckIcon,
    saving: SpinnerGapIcon,
    unsaved: CloudArrowUpIcon,
    error: WarningCircleIcon,
  }[state];
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium",
        state === "error" ? "text-destructive" : "text-muted-foreground",
        className,
      )}
    >
      {visible && showIcon && (
        <Icon
          aria-hidden="true"
          className={cn(
            "size-3.5",
            state === "saving" && "animate-spin motion-reduce:animate-none",
          )}
        />
      )}
      {visible && <span className="self-baseline">{saveStateLabel(state, t)}</span>}
    </span>
  );
}
