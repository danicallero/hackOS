"use client";

import { FormActions } from "@/components/common/form-actions";
import { SectionCard } from "@/components/common/section-card";
import type { SaveState } from "@/lib/save-state";

/** The open page form of a settings section, with its one save footer. */
export function ConfigForm({
  onSubmit,
  pending,
  state,
  children,
}: {
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  pending: boolean;
  state: SaveState;
  children: React.ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="max-w-4xl">
      <SectionCard
        variant="plain"
        stickyFooter
        bodyClassName="space-y-6 pt-0"
        footer={<FormActions pending={pending} state={state} />}
      >
        {children}
      </SectionCard>
    </form>
  );
}
