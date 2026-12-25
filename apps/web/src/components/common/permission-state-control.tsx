"use client";

import type { Icon } from "@phosphor-icons/react";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { MinusIcon } from "@phosphor-icons/react/dist/csr/Minus";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { SegmentedControl } from "@/components/common/segmented-control";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { PermissionState } from "@/lib/types";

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
    <SegmentedControl
      label={label}
      value={state}
      disabled={disabled}
      onValueChange={onChange}
      className="shrink-0"
      items={PERMISSION_STATES.map((candidate) => ({
        value: candidate,
        label: t(permissionStateMessageKey(candidate)),
        icon: STATE_ICONS[candidate],
      }))}
    />
  );
}
