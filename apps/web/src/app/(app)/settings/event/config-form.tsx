"use client";

import { ContextualSaveBar } from "@/components/common/contextual-save-bar";

export function ConfigForm({
  onSubmit,
  pending,
  dirty,
  onDiscard,
  disabled,
  error,
  children,
}: {
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  pending: boolean;
  dirty: boolean;
  onDiscard: () => void;
  disabled?: boolean;
  /** Why the last save failed. */
  error?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} noValidate className="min-w-0">
      <div className="space-y-(--space-within-section)">{children}</div>
      <ContextualSaveBar
        dirty={dirty}
        pending={pending}
        disabled={disabled}
        error={error}
        onDiscard={onDiscard}
      />
    </form>
  );
}
