"use client";

import { useId, useState } from "react";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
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
  const [missing, setMissing] = useState(false);
  return (
    <Modal
      open={open}
      pending={pending}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t("certificateRevokeTitle")}
      footer={
        <>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            {t("cancel")}
          </Button>
          <SubmitButton form={id} variant="destructive" pending={pending}>
            {t("certificateRevokeTitle")}
          </SubmitButton>
        </>
      }
    >
      <form
        noValidate
        id={id}
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          setMissing(!reason.trim());
          if (reason.trim() && !pending) onRevoke(reason.trim());
        }}
      >
        <Label htmlFor={`${id}-reason`} required>
          {t("reasonLabel")}
        </Label>
        <Input
          id={`${id}-reason`}
          aria-required
          value={reason}
          maxLength={500}
          disabled={pending}
          onChange={(event) => {
            setReason(event.target.value);
            setMissing(false);
          }}
          aria-invalid={missing || undefined}
          aria-describedby={missing ? `${id}-error` : undefined}
        />
        {missing && <FieldError id={`${id}-error`}>{t("fieldRequired")}</FieldError>}
      </form>
    </Modal>
  );
}
