"use client";

import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { apiErrorText } from "@/lib/api-error-text";
import { applicationStatusTone } from "@/lib/application-workflow";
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
  meta,
  primaryAction,
  secondaryActions,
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
  meta?: React.ReactNode;
  /** The action the current state asks for (H15: the confirmed place's ticket). */
  primaryAction?: React.ReactNode;
  secondaryActions?: React.ReactNode;
}) {
  const { t } = useLocale();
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
        meta={meta}
        primaryAction={primaryAction}
        secondaryActions={
          secondaryActions ??
          (canDiscard ? (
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
          ) : undefined)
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
