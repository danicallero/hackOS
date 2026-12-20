"use client";

import { PlainButton } from "@/components/common/plain-button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { PermissionState } from "@/lib/types";
import { cn } from "@/lib/utils";

const PERMISSION_STATES: PermissionState[] = ["deny", "inherit", "allow"];

export function permissionStateMessageKey(state: PermissionState): MessageKey {
  return state === "allow"
    ? "capabilityStateAllow"
    : state === "deny"
      ? "capabilityStateDeny"
      : "capabilityStateInherit";
}

/** Shared tri-state control for role capabilities and statistics panel ACLs. */
export function PermissionStateControl({
  state,
  disabled = false,
  hints,
  onChange,
}: {
  state: PermissionState;
  disabled?: boolean;
  /** What an option means, shown on hover where its one-word label is not enough. */
  hints?: Partial<Record<PermissionState, string>>;
  onChange: (state: PermissionState) => void;
}) {
  const { t } = useLocale();
  return (
    <TooltipProvider>
      <div className="inline-flex overflow-hidden rounded-control border">
        {PERMISSION_STATES.map((candidate, index) => {
          const option = (
            <PlainButton
              key={candidate}
              type="button"
              disabled={disabled}
              aria-pressed={state === candidate}
              onClick={() => onChange(candidate)}
              className={cn(
                "button-interaction",
                "min-h-control px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                index > 0 && "border-l",
                state === candidate
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted text-muted-foreground",
              )}
            >
              {t(permissionStateMessageKey(candidate))}
            </PlainButton>
          );
          const hint = hints?.[candidate];
          if (!hint) return option;
          return (
            <Tooltip key={candidate}>
              <TooltipTrigger asChild>{option}</TooltipTrigger>
              <TooltipContent className="max-w-72 text-pretty">{hint}</TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </TooltipProvider>
  );
}
