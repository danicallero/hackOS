import {
  type ApplicationWorkspace,
  applicationStatusNeedsAction,
  applicationStatusTone,
} from "@hackos/shared/application-workflow";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import type { Column } from "@/components/common/data-table";
import { StatusBadge } from "@/components/common/status-badge";
import { applicationStatusLabel } from "@/lib/application-workflow";
import { fmtScore, type ResponseRow } from "@/lib/applications";
import { formatEventDate } from "@/lib/datetime";
import type { Translate } from "@/lib/i18n";
import type { Language } from "@/lib/types";

/** H13 */
export function ResponseStatus({ response, t }: { response: ResponseRow; t: Translate }) {
  const rejectedBefore = (response.previous_rejections?.length ?? 0) > 0;
  return (
    <div className="flex flex-col items-start gap-1">
      {applicationStatusNeedsAction(response.status, "staff") ? (
        <StatusBadge tone={applicationStatusTone(response.status)}>
          {applicationStatusLabel(response.status, t, response.return_on_send)}
        </StatusBadge>
      ) : (
        <span className="text-sm">
          {applicationStatusLabel(response.status, t, response.return_on_send)}
        </span>
      )}
      {response.status === "waitlist" && (
        <span className="type-meta">
          {t(
            response.waitlist_origin === "direct"
              ? "waitlistOriginDirect"
              : response.waitlist_origin === "staff"
                ? "waitlistOriginStaff"
                : "waitlistOriginUnknown",
          )}
        </span>
      )}
      {rejectedBefore && (
        <StatusBadge
          tone="warning"
          icon={<ArrowCounterClockwiseIcon aria-hidden="true" />}
          className="text-xs"
        >
          {t("rejectedBefore")}
        </StatusBadge>
      )}
    </div>
  );
}

export function buildResponseColumns({
  t,
  language,
  meId,
  workspace,
}: {
  t: Translate;
  language: Language;
  meId: number | undefined;
  workspace: ApplicationWorkspace;
}): Column<ResponseRow>[] {
  const columns: Column<ResponseRow>[] = [
    {
      id: "applicant",
      header: t("applicantColumn"),
      sortable: true,
      cell: (r) => (
        <div className="space-y-0.5">
          <div className="type-row-title">{r.name}</div>
          <div className="type-meta">{r.email}</div>
        </div>
      ),
    },
    {
      id: "status",
      width: "w-48",
      header: t("statusColumn"),
      sortable: true,
      cell: (r) => <ResponseStatus response={r} t={t} />,
    },
    {
      id: "score",
      width: "w-28",
      header: t("scoreColumn"),
      align: "right",
      sortable: true,
      cell: (r) => (
        <span className="inline-flex items-center gap-(--space-related) text-sm">
          {r.reviews.some((review) => review.author_id === meId && review.score != null) && (
            <CheckCircleIcon className="text-success size-3.5" aria-label={t("reviewedByYou")} />
          )}
          <span>
            {fmtScore(r.avg_score)}
            {r.review_count > 0 && <span className="type-meta">, {r.review_count}</span>}
          </span>
        </span>
      ),
    },
    {
      id: "submitted",
      width: "w-44",
      header: t("dataStatusSubmitted"),
      align: "right",
      sortable: true,
      cell: (r) => (
        <span className="text-muted-foreground text-sm">
          {formatEventDate(r.submitted_at, language, "dateTime")}
        </span>
      ),
    },
  ];

  if (workspace === "sent") {
    columns.push({
      id: "communicated",
      width: "w-44",
      header: t("decisionDeliveryColumn"),
      align: "right",
      sortable: true,
      cell: (r) => (
        <span className="text-muted-foreground text-sm tabular-nums">
          {r.decision_sent_at
            ? formatEventDate(r.decision_sent_at, language, "dateTime")
            : t("notSentYet")}
        </span>
      ),
    });
    columns.push({
      id: "deadline",
      width: "w-44",
      header: t("confirmationDeadlineColumn"),
      align: "right",
      sortable: true,
      cell: (r) => (
        <span className="text-muted-foreground text-sm tabular-nums">
          {formatEventDate(r.confirmation_expires_at, language, "dateTime")}
        </span>
      ),
    });
  }

  return columns;
}
