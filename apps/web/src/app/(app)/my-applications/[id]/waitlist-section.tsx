"use client";

// H11, H12: the applicant must know there is no place before filling in and before submitting.

import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { HourglassIcon } from "@phosphor-icons/react/dist/csr/Hourglass";
import { useEffect, useRef } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { Alert } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n";

export function WaitlistFormNotice() {
  const { t } = useLocale();
  return (
    <Alert variant="warning" role="status" icon={<HourglassIcon />} title={t("waitlistFormTitle")}>
      <p className="whitespace-pre-line">{t("waitlistFormDesc")}</p>
    </Alert>
  );
}

export function WaitlistAck({
  checked,
  missing,
  disabled,
  onChange,
}: {
  checked: boolean;
  /** Submitting was tried without ticking it. */
  missing: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex w-full items-start gap-2">
      <Checkbox
        id="waitlist-ack"
        aria-required
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        disabled={disabled}
        aria-invalid={missing}
        aria-describedby={missing ? "waitlist-ack-error" : undefined}
      />
      <div className="min-w-0 space-y-(--space-related)">
        <Label htmlFor="waitlist-ack" required className="text-pretty font-normal">
          {t("waitlistAckLabel")}
        </Label>
        {missing && <FieldError id="waitlist-ack-error">{t("waitlistAckMissing")}</FieldError>}
      </div>
    </div>
  );
}

export function WithdrawWaitlistModal({
  open,
  pending,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<void>;
}) {
  const { t } = useLocale();
  return (
    <AlertModal
      open={open}
      onOpenChange={onOpenChange}
      title={t("withdrawFromWaitlistQuestion")}
      description={t("withdrawFromWaitlistDesc")}
      cancelLabel={t("stayOnWaitlist")}
      confirmLabel={t("leaveWaitlist")}
      destructive
      pending={pending}
      onConfirm={onConfirm}
    />
  );
}

export function SubmissionNotice({ waitlist, sender }: { waitlist: boolean; sender: string }) {
  const { t } = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  // Submitting collapses the answers above, which can leave this notice outside the viewport.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <Alert
      ref={ref}
      variant={waitlist ? "default" : "success"}
      icon={waitlist ? <EnvelopeSimpleIcon /> : undefined}
    >
      {waitlist
        ? `${t("waitlistSenderNotice", { sender })} ${t("waitlistJoinedSpam")}`
        : `${t("applicationSubmissionNoticeDecision", { sender })} ${t("applicationSubmissionNoticeSpam")}`}
    </Alert>
  );
}
