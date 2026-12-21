"use client";

// H18 report inbox: attendee reports of projects and public profiles, closed by organizers.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ChecksIcon } from "@phosphor-icons/react/dist/csr/Checks";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { Property, PropertyList } from "@/components/common/property-list";
import { KeyFacts } from "@/components/common/record-layout";
import { SkeletonRegion, SkeletonRows, SkeletonToolbar } from "@/components/common/skeletons";
import { SplitView } from "@/components/common/split-view";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useHeldList } from "@/hooks/use-held-list";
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

function ReportedLink({ report }: { report: Report }) {
  const href = report.project
    ? `/projects/${report.project.id}`
    : report.person && `/users/${report.person.id}`;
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
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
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
  const held = useHeldList(visible, (r) => r.id, {
    scope: `${status}:${query.trim()}`,
    reading: selectedKey,
  });
  if (!allowed) return <AccessDenied ask={t("reportsAccessDeniedDesc")} />;

  async function close(report: Report, next: "actioned" | "dismissed") {
    setBusy(report.id);
    try {
      await api.patch(`/api/content-reports/${report.id}`, { status: next });
      held.hold({ ...report, status: next });
      reports.reload();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotCloseReport")), t("toastReports"));
    } finally {
      setBusy(null);
    }
  }

  const loadError = reports.error ? apiErrorText(reports.error, t, t("couldNotLoadReports")) : null;

  return (
    <PageLayout width="workspace">
      <PageHeader title={t("contentReports")} />
      {loadError ? (
        <ContextualError message={loadError} onRetry={reports.reload} />
      ) : reports.loading && !reports.data ? (
        <SkeletonRegion>
          <SkeletonToolbar filters={0} />
          <SkeletonRows rows={5} meta />
        </SkeletonRegion>
      ) : (
        <SplitView
          label={t("contentReports")}
          storageKey="content-reports"
          items={held.items}
          getKey={(r) => String(r.id)}
          selectedKey={selectedKey}
          onSelectedKeyChange={setSelectedKey}
          toolbar={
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
          }
          empty={
            query.trim() || status !== "all" ? (
              <EmptyState
                art="filters"
                title={t("noResultsLabel")}
                action={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setStatus("all");
                    }}
                  >
                    {t("clearFilters")}
                  </Button>
                }
              />
            ) : (
              <EmptyState art="list" title={t("noReportsTitle")} />
            )
          }
          renderItem={(r) => (
            <span className="flex min-w-0 flex-col gap-1">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0 type-label wrap-anywhere">{reportedName(r)}</span>
                <ReportStatus status={r.status} />
              </span>
              <span className="text-muted-foreground text-meta">{t(REASON_KEY[r.reason])}</span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {formatEventDate(r.createdAt, language, "dateTime")}
              </span>
            </span>
          )}
          renderDetail={(r) => (
            <div className="space-y-(--page-section-gap)">
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <h2 className="type-section-title wrap-anywhere">
                    <ReportedLink report={r} />
                  </h2>
                  <KeyFacts>
                    <span key="kind">
                      {t(r.kind === "project" ? "reportKindProject" : "reportKindProfile")}
                    </span>
                    <span key="status">
                      <ReportStatus status={r.status} />
                    </span>
                  </KeyFacts>
                </div>
                {r.status === "open" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      disabled={busy === r.id}
                      onClick={() => void close(r, "dismissed")}
                    >
                      <XIcon aria-hidden="true" />
                      {t("dismiss")}
                    </Button>
                    <Button disabled={busy === r.id} onClick={() => void close(r, "actioned")}>
                      {t("reportMarkHandled")}
                    </Button>
                  </div>
                )}
              </header>
              <div className="space-y-2">
                <p className="type-label">{t(REASON_KEY[r.reason])}</p>
                {r.details && (
                  <p className="text-sm whitespace-pre-line wrap-anywhere text-pretty">
                    {r.details}
                  </p>
                )}
              </div>
              <PropertyList title={t("contentReports")} fold={false}>
                <Property label={t("colReporter")}>
                  <ReporterLink reporter={r.reporter} />
                </Property>
                <Property label={t("colWhen")}>
                  <span className="tabular-nums">
                    {formatEventDate(r.createdAt, language, "dateTime")}
                  </span>
                </Property>
              </PropertyList>
            </div>
          )}
        />
      )}
    </PageLayout>
  );
}
