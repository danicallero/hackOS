"use client";

import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { WalletIcon } from "@phosphor-icons/react/dist/csr/Wallet";
import { XCircleIcon } from "@phosphor-icons/react/dist/csr/XCircle";
import Link from "next/link";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import { KeyFacts } from "@/components/common/record-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { apiErrorText } from "@/lib/api-error-text";
import { applicationStatusTone } from "@/lib/application-workflow";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { statusLabel } from "../lib";

/** H12: actionable drafts use a discard control in place of a duplicate state badge. */
export function ApplicationHeader({
  title,
  description,
  status,
  closed,
  waitlist,
  canDiscard,
  discarding,
  disabled,
  onDiscard,
  submittedAt,
  confirmed,
  releasing,
  onRelease,
}: {
  title: string;
  description?: string;
  status?: string;
  /** H12: a draft that can no longer be submitted. */
  closed?: boolean;
  /** H11: the form is a waitlist, so say so next to the title. */
  waitlist?: boolean;
  canDiscard: boolean;
  discarding: boolean;
  disabled: boolean;
  onDiscard: () => Promise<void>;
  submittedAt: string | null;
  /** H15: a confirmed place leads with its ticket; releasing it asks first. */
  confirmed: boolean;
  releasing: boolean;
  onRelease: () => void;
}) {
  const { t, language } = useLocale();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function discard() {
    setError(null);
    try {
      await onDiscard();
    } catch (error) {
      setError(apiErrorText(error, t, t("couldNotDeleteApplicationDraft")));
    }
  }
  return (
    <>
      <PageHeader
        context={<BackLink href="/my-applications" label={t("myApplications")} />}
        title={title}
        className="flex-row items-start justify-between gap-2"
        description={description}
        meta={
          submittedAt ? (
            <KeyFacts>
              {t("submittedOnPrefix", {
                date: formatEventDate(submittedAt, language, "dateTime"),
              })}
            </KeyFacts>
          ) : undefined
        }
        primaryAction={
          confirmed ? (
            <Button asChild>
              <Link href="/settings/profile?tab=wallet">
                <WalletIcon aria-hidden="true" />
                {t("viewTicket")}
              </Link>
            </Button>
          ) : undefined
        }
        secondaryActions={
          confirmed ? (
            <Button variant="outline" onClick={onRelease} disabled={releasing}>
              <XCircleIcon aria-hidden="true" />
              {t("cantAttendRelease")}
            </Button>
          ) : canDiscard ? (
            <Button
              variant="outline"
              disabled={disabled || discarding}
              onClick={() => {
                setError(null);
                setOpen(true);
              }}
            >
              <TrashIcon aria-hidden="true" className="size-4 min-[360px]:hidden" />
              <span className="max-[359px]:sr-only">{t("discardApplicationDraft")}</span>
            </Button>
          ) : undefined
        }
        state={
          closed ? (
            <StatusBadge tone="neutral">{t("applicationClosed")}</StatusBadge>
          ) : waitlist ? (
            <StatusBadge tone="warning">{t("waitlist")}</StatusBadge>
          ) : !canDiscard && status ? (
            <StatusBadge tone={applicationStatusTone(status)}>{statusLabel(status, t)}</StatusBadge>
          ) : undefined
        }
      />
      <AlertModal
        open={open}
        onOpenChange={setOpen}
        title={t("discardApplicationDraft")}
        description={t("deleteApplicationDraftDescription", { name: title })}
        cancelLabel={t("cancel")}
        confirmLabel={t("discardApplicationDraft")}
        destructive
        pending={discarding}
        onConfirm={() => void discard()}
      >
        {error && <ContextualError message={error} />}
      </AlertModal>
    </>
  );
}
