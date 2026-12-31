"use client";

// H18

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ChecksIcon } from "@phosphor-icons/react/dist/csr/Checks";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import { LoadFailure } from "@/components/common/load-failure";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { Property, PropertyList } from "@/components/common/property-list";
import { KeyFacts } from "@/components/common/record-layout";
import { SkeletonRegion, SkeletonRows, SkeletonToolbar } from "@/components/common/skeletons";
import { SplitView, SplitViewHeader, SplitViewItem } from "@/components/common/split-view";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useHeldList } from "@/hooks/use-held-list";
import { useServerResource } from "@/hooks/use-server-resource";
import { useSplitItem } from "@/hooks/use-split-item";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { loadAllPages } from "@/lib/load-all-pages";
import { normalizeSearchText } from "@/lib/search-text";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import { useUrlTab } from "@/lib/url-tab";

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

const STATUSES = Object.keys(STATUS_KEY) as Status[];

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
  if (status !== "open") return <span className="text-sm">{t(STATUS_KEY[status])}</span>;
  return <StatusBadge tone="warning">{t(STATUS_KEY[status])}</StatusBadge>;
}

export default function ReportsPage() {
  const { t, language } = useLocale();
  const { can } = useSessionContext();
  const allowed = can(CAPABILITIES.USERS_WRITE) || can(CAPABILITIES.PROJECTS_EDIT);
  const { tab: status, setTab: setStatus } = useUrlTab({
    param: "status",
    values: STATUSES,
    defaultValue: "open",
  });
  const [busy, setBusy] = useState<number | null>(null);
  const [selectedKey, setSelectedKey] = useSplitItem();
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
      void reports.reload();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotCloseReport")), t("toastReports"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <PageLayout width="workspace">
      <PageHeader title={t("contentReports")} />
      {reports.error ? (
        <LoadFailure
          title={t("couldNotLoadReports")}
          error={reports.error}
          onRetry={reports.reload}
        />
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
                label: t("searchList"),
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
                  onChange: setStatus,
                  options: STATUSES.map((value) => ({
                    value,
                    label: t(STATUS_KEY[value]),
                  })),
                },
              ]}
            />
          }
          empty={
            query.trim() || (status !== "all" && status !== "open") ? (
              <EmptyState
                art="search"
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
              <EmptyState
                art="done"
                title={t(status === "open" ? "noOpenReports" : "noReportsTitle")}
              />
            )
          }
          renderItem={(r) => (
            <SplitViewItem
              title={reportedName(r)}
              status={<ReportStatus status={r.status} />}
              meta={t(REASON_KEY[r.reason])}
              time={formatEventDate(r.createdAt, language, "dateTime")}
            />
          )}
          renderDetail={(r) => (
            <div className="space-y-(--space-within-section)">
              <SplitViewHeader
                title={<ReportedLink report={r} />}
                facts={
                  <KeyFacts>
                    <span key="kind">
                      {t(r.kind === "project" ? "reportKindProject" : "reportKindProfile")}
                    </span>
                    <span key="status">
                      <ReportStatus status={r.status} />
                    </span>
                  </KeyFacts>
                }
                actions={
                  r.status === "open" && (
                    <>
                      <Button
                        variant="outline"
                        disabled={busy === r.id}
                        onClick={() => void close(r, "dismissed")}
                      >
                        {t("dismissReport")}
                      </Button>
                      <Button disabled={busy === r.id} onClick={() => void close(r, "actioned")}>
                        {t("reportMarkHandled")}
                      </Button>
                    </>
                  )
                }
              />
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
