"use client";

import { type ReactNode, useId } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

/** The last look before something goes out, or before its time is set. */
export function ReviewModal({
  title,
  description,
  confirmLabel,
  canConfirm,
  pending,
  onConfirm,
  onClose,
  failure,
  fields,
  children,
}: {
  title: string;
  description?: string;
  confirmLabel: string;
  canConfirm: boolean;
  pending: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
  failure: string | null;
  /** A form of its own: Enter in anything below it must not confirm. */
  fields?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const formId = useId();
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      pending={pending}
      size="lg"
      title={title}
      description={description}
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            {t("cancel")}
          </Button>
          <SubmitButton form={formId} pending={pending} disabled={!canConfirm}>
            {confirmLabel}
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-(--page-section-gap)">
        {failure !== null && <ContextualError message={failure} />}
        <form
          id={formId}
          noValidate
          hidden={!fields}
          onSubmit={(event) => {
            event.preventDefault();
            void onConfirm();
          }}
        >
          {fields}
        </form>
        {children}
      </div>
    </Modal>
  );
}
