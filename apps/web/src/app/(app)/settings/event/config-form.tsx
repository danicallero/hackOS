"use client";

import { FormActions } from "@/components/common/form-actions";
import type { SaveState } from "@/lib/save-state";

/** The open page form of a settings section, with its one save footer. */
export function ConfigForm({
  onSubmit,
  pending,
  state,
  disabled,
  noValidate,
  showActions = true,
  children,
}: {
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  pending: boolean;
  state: SaveState;
  disabled?: boolean;
  noValidate?: boolean;
  /** False until the values the save would send have loaded. */
  showActions?: boolean;
  children: React.ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} noValidate={noValidate} className="max-w-4xl">
      <div className="space-y-6">{children}</div>
      {showActions && (
        <div className="form-action-footer">
          <FormActions pending={pending} state={state} disabled={disabled} />
        </div>
      )}
    </form>
  );
}
