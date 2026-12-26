"use client";

import type { ReactNode } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { SaveStatus } from "@/components/common/save-status";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useLocale } from "@/lib/i18n";
import type { SaveState } from "@/lib/save-state";

/** H12, H20: docs/design-web.md § Persistent actions and save feedback. */
export function DraftSubmitBar({
  saveState,
  saving,
  submitting,
  disabled,
  canSubmit,
  progress,
  submitLabel,
  error,
  children,
  onSave,
  onSubmit,
}: {
  saveState: SaveState;
  saving: boolean;
  submitting: boolean;
  disabled: boolean;
  canSubmit: boolean;
  /** Required answers. */
  progress: { done: number; total: number };
  submitLabel: string;
  error?: ReactNode;
  /** What the person accepts before submitting. */
  children?: ReactNode;
  onSave: () => void;
  /** Omit where the person may only save. */
  onSubmit?: () => void;
}) {
  const { t } = useLocale();
  const busy = saving || submitting;
  return (
    <>
      {children}
      <div className="form-action-footer @container w-full max-w-(--page-width-form) space-y-(--space-within-section)">
        <Progress
          value={progress.total ? progress.done : 1}
          max={progress.total || 1}
          aria-label={t("requiredAnswersProgress", progress)}
          size="thin"
          className="absolute inset-x-0 top-0 rounded-none"
        />
        {error}
        <ActionGroup className="@max-[22rem]:gap-1 @max-sm:*:data-[slot=button]:px-3! @max-[22rem]:*:data-[slot=button]:px-2!">
          {onSubmit && (
            <SubmitButton
              type="button"
              onClick={onSubmit}
              pending={submitting}
              disabled={saving || disabled || !canSubmit}
            >
              {submitLabel}
            </SubmitButton>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={onSave}
            disabled={busy || disabled}
            loading={saving}
          >
            {t("saveDraft")}
          </Button>
          <SaveStatus
            state={busy ? "saving" : saveState}
            showIcon={!busy}
            // #1868: two buttons leave a phone no room for the text.
            labelClassName={onSubmit && "@max-lg:sr-only"}
          />
        </ActionGroup>
      </div>
    </>
  );
}
