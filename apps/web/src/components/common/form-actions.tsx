"use client";

import { ActionGroup } from "@/components/common/action-group";
import { SaveStatus } from "@/components/common/save-status";
import { ShortcutTooltip } from "@/components/common/shortcut-hint";
import { SubmitButton } from "@/components/common/submit-button";
import { useLocale } from "@/lib/i18n";
import type { SaveState } from "@/lib/save-state";
import { SAVE_SHORTCUT_ATTR } from "@/lib/shortcuts";

/** #1182: the submit is the scope's ⌘S/Ctrl+S target (lib/shortcuts.ts). */
export function FormActions({
  pending,
  state,
  disabled = false,
  form,
  secondaryActions,
  submitLabel,
}: {
  pending: boolean;
  state: SaveState;
  disabled?: boolean;
  form?: string;
  secondaryActions?: React.ReactNode;
  /** In a guided flow the primary action is always enabled and the save status is hidden. */
  submitLabel?: string;
}) {
  const { t } = useLocale();
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      {submitLabel ? (
        <span />
      ) : (
        <SaveStatus state={pending ? "saving" : state} showIcon={!pending} />
      )}
      <ActionGroup className="ml-auto">
        {secondaryActions}
        <ShortcutTooltip shortcut="save">
          <SubmitButton
            pending={pending}
            disabled={submitLabel ? false : disabled}
            form={form}
            {...{ [SAVE_SHORTCUT_ATTR]: pending ? "saving" : state }}
          >
            {submitLabel ?? t("saveChanges")}
          </SubmitButton>
        </ShortcutTooltip>
      </ActionGroup>
    </div>
  );
}
