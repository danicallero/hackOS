"use client";

import {
  applicationStatusNeedsAction,
  applicationStatusTone,
} from "@hackos/shared/application-workflow";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import { KeyFacts } from "@/components/common/record-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { statusLabel } from "@/lib/my-applications";

/** H12 */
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
  /** H12 */
  closed?: boolean;
  /** H11 */
  waitlist?: boolean;
  canDiscard: boolean;
  discarding: boolean;
  disabled: boolean;
  onDiscard: () => Promise<void>;
  submittedAt: string | null;
  /** H15 */
  confirmed: boolean;
  releasing: boolean;
  onRelease: () => void;
}) {
  const { t, language } = useLocale();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownStatus = !closed && !waitlist && !canDiscard ? status : undefined;
  const flagged = shownStatus && applicationStatusNeedsAction(shownStatus, "applicant");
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
          submittedAt || closed || (shownStatus && !flagged) ? (
            <KeyFacts>
              {closed && <span key="closed">{t("applicationClosed")}</span>}
              {shownStatus && !flagged && <span key="status">{statusLabel(shownStatus, t)}</span>}
              {submittedAt &&
                t("submittedOnPrefix", {
                  date: formatEventDate(submittedAt, language, "dateTime"),
                })}
            </KeyFacts>
          ) : undefined
        }
        secondaryActions={
          confirmed ? (
            <Button variant="outline" onClick={onRelease} disabled={releasing}>
              {t("toastReleasePlace")}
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
              <TrashIcon aria-hidden="true" />
              {t("deleteApplicationDraft")}
            </Button>
          ) : undefined
        }
        state={
          !closed && waitlist ? (
            <StatusBadge tone="warning">{t("waitlist")}</StatusBadge>
          ) : flagged ? (
            <StatusBadge tone={applicationStatusTone(shownStatus)}>
              {statusLabel(shownStatus, t)}
            </StatusBadge>
          ) : undefined
        }
      />
      <AlertModal
        open={open}
        onOpenChange={setOpen}
        title={t("deleteApplicationDraftQuestion", { name: title })}
        description={t("deleteApplicationDraftDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("deleteApplicationDraft")}
        destructive
        pending={discarding}
        onConfirm={() => void discard()}
      >
        {error && <ContextualError message={error} />}
      </AlertModal>
    </>
  );
}
