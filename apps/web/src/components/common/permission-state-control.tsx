"use client";

import type { Icon } from "@phosphor-icons/react";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { MinusIcon } from "@phosphor-icons/react/dist/csr/Minus";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { PlainButton } from "@/components/common/plain-button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { PermissionState } from "@/lib/types";
import { cn } from "@/lib/utils";

const PERMISSION_STATES: PermissionState[] = ["deny", "inherit", "allow"];

const STATE_ICONS = { deny: XIcon, inherit: MinusIcon, allow: CheckIcon } satisfies Record<
  PermissionState,
  Icon
>;

export function permissionStateMessageKey(state: PermissionState): MessageKey {
  return state === "allow"
    ? "capabilityStateAllow"
    : state === "deny"
      ? "capabilityStateDeny"
      : "capabilityStateInherit";
}

export function PermissionStateControl({
  label,
  state,
  disabled = false,
  onChange,
}: {
  /** The permission, already localized. */
  label: string;
  state: PermissionState;
  disabled?: boolean;
  onChange: (state: PermissionState) => void;
}) {
  const { t } = useLocale();
  return (
    <fieldset
      aria-label={label}
      className="m-0 inline-flex min-w-0 shrink-0 overflow-hidden rounded-control border p-0"
    >
      {PERMISSION_STATES.map((candidate, index) => {
        const StateIcon = STATE_ICONS[candidate];
        return (
          <PlainButton
            key={candidate}
            type="button"
            disabled={disabled}
            aria-pressed={state === candidate}
            onClick={() => onChange(candidate)}
            className={cn(
              "button-interaction",
              "min-h-control px-2.5 py-1 max-sm:flex max-sm:w-control max-sm:items-center max-sm:justify-center max-sm:px-0 type-label transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              index > 0 && "border-l",
              state === candidate
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted text-muted-foreground",
            )}
          >
            <StateIcon aria-hidden="true" className="size-4 sm:hidden" />
            <span className="max-sm:sr-only">{t(permissionStateMessageKey(candidate))}</span>
          </PlainButton>
        );
      })}
    </fieldset>
  );
}
