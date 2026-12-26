"use client";

import type { ReactNode } from "react";
import { Modal } from "@/components/common/modal";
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
  children,
}: {
  title: string;
  description?: string;
  confirmLabel: string;
  canConfirm: boolean;
  pending: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useLocale();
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
          <Button
            type="button"
            loading={pending}
            disabled={!canConfirm}
            onClick={() => void onConfirm()}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-(--page-section-gap)">{children}</div>
    </Modal>
  );
}
