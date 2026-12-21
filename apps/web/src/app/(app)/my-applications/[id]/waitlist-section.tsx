"use client";

// H11/H12: waitlist wording around an application. The applicant must know,
// before filling in and before submitting, that there is no place for them.

import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { HourglassIcon } from "@phosphor-icons/react/dist/csr/Hourglass";
import { useEffect, useRef } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n";

/** Shown above the form while it is a waitlist. */
export function WaitlistFormNotice() {
  const { t } = useLocale();
  return (
    <Alert variant="warning" role="status">
      <HourglassIcon aria-hidden="true" />
      <AlertTitle>{t("waitlistFormTitle")}</AlertTitle>
      <AlertDescription className="whitespace-pre-line">{t("waitlistFormDesc")}</AlertDescription>
    </Alert>
  );
}

/** Required confirmation before the submit button becomes available. */
export function WaitlistAck({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex w-full items-start gap-2">
      <Checkbox
        id="waitlist-ack"
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        disabled={disabled}
      />
      <Label htmlFor="waitlist-ack" className="text-pretty font-normal leading-snug">
        {t("waitlistAckLabel")}
        <span aria-hidden="true" className="text-destructive">
          {" "}
          *
        </span>
      </Label>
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
      title={t("withdrawFromWaitlist")}
      description={t("withdrawFromWaitlistDesc")}
      cancelLabel={t("stayOnWaitlist")}
      confirmLabel={t("yesWithdrawFromWaitlist")}
      destructive
      pending={pending}
      onConfirm={onConfirm}
    />
  );
}

/** What happens next, right after submitting: the address decisions come from. */
export function SubmissionNotice({ waitlist, sender }: { waitlist: boolean; sender: string }) {
  const { t } = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  // The answers above it collapse to read-only on submit, so the notice can
  // land outside the viewport.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <Alert ref={ref} variant={waitlist ? "default" : "success"}>
      {waitlist ? (
        <EnvelopeSimpleIcon aria-hidden="true" />
      ) : (
        <CheckCircleIcon aria-hidden="true" />
      )}
      {!waitlist && <AlertTitle>{t("applicationSubmissionNoticeTitle")}</AlertTitle>}
      <AlertDescription>
        <p className="text-pretty">
          {waitlist
            ? t("waitlistSenderNotice", { sender })
            : t("applicationSubmissionNoticeDecision", { sender })}
        </p>
        <p className="text-pretty">
          {waitlist ? t("waitlistJoinedSpam") : t("applicationSubmissionNoticeSpam")}
        </p>
      </AlertDescription>
    </Alert>
  );
}
