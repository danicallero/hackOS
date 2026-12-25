"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { CloudArrowUpIcon } from "@phosphor-icons/react/dist/csr/CloudArrowUp";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { Spinner } from "@/components/ui/spinner";
import { useSaveMade } from "@/hooks/use-save-made";
import { useLocale } from "@/lib/i18n";
import { type SaveState, saveStateLabel } from "@/lib/save-state";
import { cn } from "@/lib/utils";

/**
 * The live region stays mounted so screen readers announce changes. Give it a `key` when one
 * instance serves several records.
 */
export function SaveStatus({
  state,
  className,
  labelClassName,
  showIcon = true,
}: {
  state: SaveState;
  className?: string;
  labelClassName?: string;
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
        "inline-flex min-h-4 items-center gap-(--space-related) type-label",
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
      {visible && (
        <span className={cn("self-baseline", labelClassName)}>{saveStateLabel(state, t)}</span>
      )}
    </span>
  );
}
