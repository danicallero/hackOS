"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { CloudArrowUpIcon } from "@phosphor-icons/react/dist/csr/CloudArrowUp";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { Spinner } from "@/components/common/spinner";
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
    saving: null,
    unsaved: CloudArrowUpIcon,
    error: WarningCircleIcon,
  }[state];
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex min-h-4 items-center gap-(--space-related) text-xs font-medium",
        state === "error" ? "text-destructive" : "text-muted-foreground",
        className,
      )}
    >
      {visible &&
        showIcon &&
        (Icon ? (
          <Icon aria-hidden="true" className="size-3.5" />
        ) : (
          <Spinner className="size-3.5" />
        ))}
      {visible && <span className="self-baseline">{saveStateLabel(state, t)}</span>}
    </span>
  );
}
