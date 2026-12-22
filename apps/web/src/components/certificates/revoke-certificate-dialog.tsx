"use client";

import { useId, useState } from "react";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n";

/** Mount with a fresh `key` per certificate. The caller closes it once the revocation succeeds. */
export function RevokeCertificateDialog({
  open,
  pending,
  onClose,
  onRevoke,
}: {
  open: boolean;
  pending: boolean;
  onClose: () => void;
  onRevoke: (reason: string) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const [reason, setReason] = useState("");
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={t("certificateRevokeTitle")}
      footer={
        <>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            {t("cancel")}
          </Button>
          <SubmitButton form={id} pending={pending} disabled={!reason.trim()}>
            {t("certificateRevoke")}
          </SubmitButton>
        </>
      }
    >
      <form
        id={id}
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (reason.trim() && !pending) onRevoke(reason.trim());
        }}
      >
        <Label htmlFor={`${id}-reason`}>{t("reasonLabel")}</Label>
        <Input
          id={`${id}-reason`}
          value={reason}
          maxLength={500}
          disabled={pending}
          onChange={(event) => setReason(event.target.value)}
        />
      </form>
    </Modal>
  );
}
