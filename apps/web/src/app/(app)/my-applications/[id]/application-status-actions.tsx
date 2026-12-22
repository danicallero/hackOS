"use client";

// H12, H15

import { WalletIcon } from "@phosphor-icons/react/dist/csr/Wallet";
import Link from "next/link";
import { ContextualError } from "@/components/common/contextual-error";
import { OutcomePanel } from "@/components/common/outcome-panel";
import { Button } from "@/components/ui/button";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { ActionError, MyResponseDetail } from "@/lib/my-applications";

interface ApplicationStatusActionsProps {
  response: MyResponseDetail | null;
  status: string | undefined;
  canConfirm: boolean;
  /** The form can be filled in and sent. */
  drafting: boolean;
  closesAt: string | null;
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
  drafting,
  closesAt,
  acting,
  actionError,
  onConfirm,
  onOpenRelease,
  onOpenWithdraw,
  onRetry,
}: ApplicationStatusActionsProps) {
  const { t, language } = useLocale();
  const returnedReason = status === "draft" ? response?.rejection_reason : null;

  return (
    <>
      {(returnedReason || drafting) && (
        <OutcomePanel
          art="inbox"
          title={returnedReason ? t("returnedForChanges") : t("notSubmittedYet")}
          description={returnedReason ?? undefined}
        >
          {drafting && closesAt && (
            <p className="type-label tabular-nums">
              {t("applicationOpenUntil", {
                date: formatEventDate(closesAt, language, "dateTime"),
              })}
            </p>
          )}
        </OutcomePanel>
      )}

      {canConfirm && (
        <OutcomePanel
          art="gift"
          title={t("youreInConfirmTitle")}
          description={t("youreInConfirmDesc")}
        >
          {response?.confirmation_expires_at && (
            <p className="type-label tabular-nums">
              {t("deadlineLabel", {
                date: formatEventDate(response.confirmation_expires_at, language, "dateTime"),
              })}
            </p>
          )}
          <div className="flex flex-wrap gap-2 max-sm:justify-center">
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
        </OutcomePanel>
      )}

      {status === "confirmed" && (
        <OutcomePanel title={t("placeConfirmedSeeYou")}>
          <Button asChild className="w-full sm:w-auto">
            <Link href="/settings/profile?tab=wallet">
              <WalletIcon aria-hidden="true" />
              {t("viewTicket")}
            </Link>
          </Button>
        </OutcomePanel>
      )}

      {status === "waitlist" && (
        <OutcomePanel art="queue" title={t("onWaitlistTitle")} description={t("onWaitlistDesc")}>
          <div className="flex flex-wrap gap-2 max-sm:justify-center">
            <Button
              variant="outline"
              onClick={onOpenWithdraw}
              disabled={acting}
              className="w-full sm:w-auto"
            >
              {t("withdrawFromWaitlist")}
            </Button>
          </div>
        </OutcomePanel>
      )}

      {actionError &&
        (actionError.action === "confirm" ||
          actionError.action === "decline" ||
          actionError.action === "withdraw") && (
          <ContextualError
            message={actionError.message}
            error={actionError.cause}
            onRetry={onRetry}
          />
        )}
      {status === "rejected" && (
        <OutcomePanel
          art="sad"
          title={t("applicationRejectedTitle")}
          description={response?.rejection_reason ?? undefined}
        />
      )}
      {status === "declined" && (
        <OutcomePanel
          art="goodbye"
          title={t("declinedThisPlaceTitle")}
          description={t("declinedThisPlaceDesc")}
        />
      )}
      {status === "expired" && (
        <OutcomePanel
          art="clock"
          title={t("confirmationExpiredTitle")}
          description={t("confirmationExpiredDesc")}
        />
      )}
    </>
  );
}
