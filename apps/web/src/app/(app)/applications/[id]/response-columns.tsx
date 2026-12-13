import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import type { Column } from "@/components/common/data-table";
import { StatusBadge } from "@/components/common/status-badge";
import {
  APPLICATION_STATUS_ORDER,
  type ApplicationWorkspace,
  applicationStatusLabel,
  applicationStatusTone,
} from "@/lib/application-workflow";
import { fmtScore, type ResponseRow } from "@/lib/applications";
import { formatEventDate } from "@/lib/datetime";
import type { Translate } from "@/lib/i18n";
import type { Language } from "@/lib/types";

/** Status badge, plus a marker when a re-review follows an earlier rejection (H13). */
export function ResponseStatus({ response, t }: { response: ResponseRow; t: Translate }) {
  const rejectedBefore = (response.previous_rejections?.length ?? 0) > 0;
  return (
    <div className="flex flex-col items-start gap-1">
      <StatusBadge tone={applicationStatusTone(response.status)}>
        {applicationStatusLabel(response.status, t, response.return_on_send)}
      </StatusBadge>
      {response.status === "waitlist" && (
        <span className="text-muted-foreground text-xs">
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
        <span className="inline-flex items-center gap-1 text-xs">
          <ArrowCounterClockwiseIcon className="text-warning size-3.5" aria-hidden="true" />
          {t("rejectedBefore")}
        </span>
      )}
    </div>
  );
}

/** Table columns of the responses list; the Sent workspace adds delivery and deadline. */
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
      sortValue: (r) => (r.name ?? r.email).toLowerCase(),
      cell: (r) => (
        <div className="space-y-0.5">
          <div className="font-medium">{r.name ?? "—"}</div>
          <div className="text-muted-foreground text-xs">{r.email}</div>
        </div>
      ),
    },
    {
      id: "status",
      width: "w-48",
      header: t("statusColumn"),
      sortValue: (r) => APPLICATION_STATUS_ORDER.indexOf(r.status),
      cell: (r) => <ResponseStatus response={r} t={t} />,
    },
    {
      id: "score",
      width: "w-28",
      header: t("scoreColumn"),
      align: "right",
      sortValue: (r) => Number(r.avg_score ?? -1),
      cell: (r) => (
        <span className="inline-flex items-center gap-1.5 text-sm">
          {r.reviews.some((review) => review.author_id === meId && review.score != null) && (
            <CheckCircleIcon className="text-success size-3.5" aria-label={t("reviewedByYou")} />
          )}
          {fmtScore(r.avg_score)}
          {r.review_count > 0 && (
            <span className="text-muted-foreground text-xs"> · {r.review_count}</span>
          )}
        </span>
      ),
    },
    {
      id: "submitted",
      width: "w-44",
      header: t("dataStatusSubmitted"),
      align: "right",
      sortValue: (r) => r.submitted_at ?? "",
      cell: (r) => (
        <span className="text-muted-foreground text-sm">
          {formatEventDate(r.submitted_at, language, "dateTime") || "—"}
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
      sortValue: (r) => r.decision_sent_at ?? "",
      cell: (r) => (
        <span className="text-muted-foreground text-sm tabular-nums">
          {r.decision_sent_at
            ? formatEventDate(r.decision_sent_at, language, "dateTime") || "—"
            : t("notSentYet")}
        </span>
      ),
    });
    columns.push({
      id: "deadline",
      width: "w-44",
      header: t("confirmationDeadlineColumn"),
      align: "right",
      sortValue: (r) => r.confirmation_expires_at ?? "",
      cell: (r) => (
        <span className="text-muted-foreground text-sm tabular-nums">
          {r.confirmation_expires_at
            ? formatEventDate(r.confirmation_expires_at, language, "dateTime") || "—"
            : "—"}
        </span>
      ),
    });
  }

  return columns;
}
