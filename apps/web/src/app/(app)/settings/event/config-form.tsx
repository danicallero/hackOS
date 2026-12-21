"use client";

import { ContextualSaveBar } from "@/components/common/contextual-save-bar";

/** The open page form of a settings section, saved from its contextual save bar. */
export function ConfigForm({
  onSubmit,
  pending,
  dirty,
  onDiscard,
  disabled,
  noValidate,
  children,
}: {
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  pending: boolean;
  dirty: boolean;
  onDiscard: () => void;
  disabled?: boolean;
  noValidate?: boolean;
  children: React.ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} noValidate={noValidate} className="min-w-0">
      <div className="space-y-(--page-section-gap)">{children}</div>
      <ContextualSaveBar
        dirty={dirty}
        pending={pending}
        disabled={disabled}
        onDiscard={onDiscard}
      />
    </form>
  );
}
