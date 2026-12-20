"use client";

// H18 report inbox: attendee reports of projects and public profiles, closed by organizers.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { ChecksIcon } from "@phosphor-icons/react/dist/csr/Checks";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileRow } from "@/components/common/mobile-row";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import type { RowAction } from "@/components/common/row-actions";
import { StatusBadge } from "@/components/common/status-badge";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { loadAllPages } from "@/lib/load-all-pages";
import { normalizeSearchText } from "@/lib/search-text";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

type Status = "open" | "actioned" | "dismissed" | "all";
type Person = { id: number; name: string | null; surname: string | null };
interface Report {
  id: number;
  kind: "project" | "profile";
  reason: "inappropriate" | "harassment" | "spam" | "other";
  details: string | null;
  status: "open" | "actioned" | "dismissed";
  createdAt: string;
  reporter: Person;
  project: { id: number; name: string } | null;
  person: Person | null;
}

const REASON_KEY: Record<Report["reason"], MessageKey> = {
  inappropriate: "reportReasonInappropriate",
  harassment: "reportReasonHarassment",
  spam: "reportReasonSpam",
  other: "reportReasonOther",
};
const STATUS_KEY: Record<Status, MessageKey> = {
  open: "reportStatusOpen",
  actioned: "reportStatusActioned",
  dismissed: "reportStatusDismissed",
  all: "reportStatusAll",
};

const personName = (person: Person) =>
  [person.name, person.surname].filter(Boolean).join(" ") || `#${person.id}`;

const reportedName = (report: Report) =>
  report.project?.name ?? (report.person ? personName(report.person) : `#${report.id}`);

const reportedHref = (report: Report) =>
  report.project
    ? `/projects/${report.project.id}`
    : report.person
      ? `/users/${report.person.id}`
      : null;

function ReportedLink({ report }: { report: Report }) {
  const href = reportedHref(report);
  return href ? (
    <Link href={href} className="hover:underline">
      {reportedName(report)}
    </Link>
  ) : (
    reportedName(report)
  );
}

function ReporterLink({ reporter }: { reporter: Person }) {
  return (
    <Link href={`/users/${reporter.id}`} className="hover:underline">
      {personName(reporter)}
    </Link>
  );
}

function ReportStatus({ status }: { status: Report["status"] }) {
  const { t } = useLocale();
  return (
    <StatusBadge tone={status === "open" ? "warning" : "neutral"}>
      {t(STATUS_KEY[status])}
    </StatusBadge>
  );
}

export default function ReportsPage() {
  const { t, language } = useLocale();
  const { can } = useSessionContext();
  const allowed = can(CAPABILITIES.USERS_WRITE) || can(CAPABILITIES.PROJECTS_EDIT);
  const [status, setStatus] = useState<Status>("open");
  const [busy, setBusy] = useState<number | null>(null);
  const reports = useServerResource(
    ["content-reports", status],
    (signal) =>
      loadAllPages((page) =>
        api.get<{ items: Report[]; total: number }>("/api/content-reports", {
          signal,
          query: { status, ...page },
        }),
      ).then((items) => ({ items })),
    { enabled: allowed },
  );
  const [query, setQuery] = useState("");
  const items = reports.data?.items;
  const visible = useMemo(() => {
    const search = normalizeSearchText(query.trim());
    return (items ?? []).filter((r) =>
      normalizeSearchText(
        `${reportedName(r)} ${personName(r.reporter)} ${t(REASON_KEY[r.reason])} ${r.details ?? ""}`,
      ).includes(search),
    );
  }, [items, query, t]);
  if (!allowed) return <AccessDenied ask={t("reportsAccessDeniedDesc")} />;

  async function close(report: Report, next: "actioned" | "dismissed") {
    setBusy(report.id);
    try {
      await api.patch(`/api/content-reports/${report.id}`, { status: next });
      reports.reload();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotCloseReport")), t("toastReports"));
    } finally {
      setBusy(null);
    }
  }

  const columns: Column<Report>[] = [
    {
      id: "reported",
      header: t("colReported"),
      width: "w-[22%]",
      sortValue: (r) => reportedName(r).toLowerCase(),
      cell: (r) => (
        <div>
          <p className="truncate font-medium">{reportedName(r)}</p>
          <p {...ROW_META}>{t(r.kind === "project" ? "reportKindProject" : "reportKindProfile")}</p>
        </div>
      ),
    },
    {
      id: "reason",
      header: t("colReason"),
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate">{t(REASON_KEY[r.reason])}</p>
          {r.details && <p {...ROW_META}>{r.details}</p>}
        </div>
      ),
    },
    {
      id: "reporter",
      header: t("colReporter"),
      width: "w-[16%]",
      sortValue: (r) => personName(r.reporter).toLowerCase(),
      cell: (r) => <ReporterLink reporter={r.reporter} />,
    },
    {
      id: "when",
      header: t("colWhen"),
      width: "w-40",
      sortValue: (r) => r.createdAt,
      className: "tabular-nums @max-5xl:hidden",
      headerClassName: "@max-5xl:hidden",
      cell: (r) => formatEventDate(r.createdAt, language, "dateTime"),
    },
    {
      id: "state",
      header: t("colStatus"),
      width: "w-32",
      cell: (r) => <ReportStatus status={r.status} />,
    },
  ];

  const rowActions = (r: Report): RowAction[] =>
    r.status === "open"
      ? [
          {
            id: "handled",
            label: t("reportMarkHandled"),
            icon: <CheckIcon aria-hidden="true" />,
            showLabel: true,
            disabled: busy === r.id,
            onSelect: () => void close(r, "actioned"),
          },
          {
            id: "dismiss",
            label: t("dismiss"),
            icon: <XIcon aria-hidden="true" />,
            disabled: busy === r.id,
            onSelect: () => void close(r, "dismissed"),
          },
        ]
      : [];

  return (
    <PageLayout>
      <PageHeader title={t("contentReports")} />
      <ListToolbar
        search={{
          label: t("searchTable"),
          placeholder: t("filterPlaceholder"),
          value: query,
          onValueChange: setQuery,
        }}
        filters={[
          {
            id: "status",
            label: t("colStatus"),
            icon: ChecksIcon,
            type: "single",
            value: status,
            resetValue: "all",
            onChange: (value) => setStatus(value as Status),
            options: (Object.keys(STATUS_KEY) as Status[]).map((value) => ({
              value,
              label: t(STATUS_KEY[value]),
            })),
          },
        ]}
      />
      <DataTable
        tableClassName="min-w-[48rem]"
        columns={columns}
        data={visible}
        getRowId={(r) => String(r.id)}
        stateKey="content-reports"
        loading={reports.loading && !reports.data}
        error={
          reports.error
            ? {
                message: apiErrorText(reports.error, t, t("couldNotLoadReports")),
                onRetry: reports.reload,
              }
            : undefined
        }
        rowActions={rowActions}
        getRowHref={reportedHref}
        renderMobileRow={(r) => (
          <MobileRow
            title={<ReportedLink report={r} />}
            name={reportedName(r)}
            actions={rowActions(r)}
          >
            <p className="text-foreground w-full text-sm">
              {t(REASON_KEY[r.reason])}
              {r.details && <span className="text-muted-foreground block">{r.details}</span>}
            </p>
            <span>{t(r.kind === "project" ? "reportKindProject" : "reportKindProfile")}</span>
            <span>
              {t("colReporter")}: <ReporterLink reporter={r.reporter} />
            </span>
            <span className="tabular-nums">
              {formatEventDate(r.createdAt, language, "dateTime")}
            </span>
            <ReportStatus status={r.status} />
          </MobileRow>
        )}
        filteredEmpty={{ active: Boolean(query.trim()), onClear: () => setQuery("") }}
        empty={{ title: t("noReportsTitle") }}
      />
    </PageLayout>
  );
}
