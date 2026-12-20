"use client";

// Applicant confirmation and outcome states (H12, H15): keep the place decision
// separate from the editable answer form so each state remains easy to scan.

import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { WalletIcon } from "@phosphor-icons/react/dist/csr/Wallet";
import { XCircleIcon } from "@phosphor-icons/react/dist/csr/XCircle";
import Link from "next/link";
import { ContextualError } from "@/components/common/contextual-error";
import { PageSection } from "@/components/common/page-section";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { ActionError, MyResponseDetail } from "../lib";

interface ApplicationStatusActionsProps {
  response: MyResponseDetail | null;
  status: string | undefined;
  canConfirm: boolean;
  acting: boolean;
  actionError: ActionError | null;
  onConfirm: () => void;
  onOpenRelease: () => void;
  onOpenWithdraw: () => void;
  onRetry: () => void;
}

export function ApplicationStatusActions({
  response,
  status,
  canConfirm,
  acting,
  actionError,
  onConfirm,
  onOpenRelease,
  onOpenWithdraw,
  onRetry,
}: ApplicationStatusActionsProps) {
  const { t, language } = useLocale();

  return (
    <>
      {canConfirm && (
        <StatusSection title={t("youreInConfirmTitle")} description={t("youreInConfirmDesc")}>
          {response?.confirmation_expires_at && (
            <p className="text-sm font-medium tabular-nums">
              {t("deadlineLabel", {
                date: formatEventDate(response.confirmation_expires_at, language, "dateTime"),
              })}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={onConfirm}
              disabled={acting}
              className="w-full sm:w-auto"
              loading={acting}
            >
              {t("confirmPlace")}
            </Button>
            <Button
              variant="outline"
              onClick={onOpenRelease}
              disabled={acting}
              className="w-full sm:w-auto"
            >
              {t("declineInvite")}
            </Button>
          </div>
        </StatusSection>
      )}

      {status === "confirmed" && (
        <StatusSection title={t("placeConfirmed")}>
          <div className="flex flex-wrap gap-2">
            <Button asChild className="w-full sm:w-auto">
              <Link href="/settings/profile?tab=wallet">
                <WalletIcon aria-hidden="true" />
                {t("viewTicket")}
              </Link>
            </Button>
            <Button
              variant="outline"
              onClick={onOpenRelease}
              disabled={acting}
              className="w-full sm:w-auto"
            >
              <XCircleIcon aria-hidden="true" />
              {t("cantAttendRelease")}
            </Button>
          </div>
        </StatusSection>
      )}

      {status === "waitlist" && (
        <StatusSection title={t("onWaitlistTitle")} description={t("onWaitlistDesc")}>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={onOpenWithdraw}
              disabled={acting}
              className="w-full sm:w-auto"
            >
              {t("withdrawFromWaitlist")}
            </Button>
          </div>
        </StatusSection>
      )}

      {actionError &&
        (actionError.action === "confirm" ||
          actionError.action === "decline" ||
          actionError.action === "withdraw") && (
          <ContextualError message={actionError.message} onRetry={onRetry} />
        )}
      {status === "draft" && response?.rejection_reason && (
        <Alert variant="warning" role="status">
          <ArrowCounterClockwiseIcon aria-hidden="true" />
          <AlertTitle>{t("returnedForChanges")}</AlertTitle>
          <AlertDescription className="whitespace-pre-line">
            {response.rejection_reason}
          </AlertDescription>
        </Alert>
      )}
      {status === "rejected" && response?.rejection_reason && (
        <Alert role="status">
          <XCircleIcon aria-hidden="true" />
          <AlertTitle>{t("rejectionReason")}</AlertTitle>
          <AlertDescription className="whitespace-pre-line">
            {response.rejection_reason}
          </AlertDescription>
        </Alert>
      )}
      {status === "declined" && (
        <Alert role="status">
          <XCircleIcon aria-hidden="true" />
          <AlertTitle>{t("declinedThisPlaceTitle")}</AlertTitle>
          <AlertDescription>{t("declinedThisPlaceDesc")}</AlertDescription>
        </Alert>
      )}
      {status === "expired" && (
        <Alert role="status">
          <XCircleIcon aria-hidden="true" />
          <AlertTitle>{t("confirmationExpiredTitle")}</AlertTitle>
          <AlertDescription>{t("confirmationExpiredDesc")}</AlertDescription>
        </Alert>
      )}
    </>
  );
}

function StatusSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <PageSection prominent title={title}>
      <div className="space-y-3">
        {description && <p className="text-sm text-muted-foreground text-pretty">{description}</p>}
        {children}
      </div>
    </PageSection>
  );
}
