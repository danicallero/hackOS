"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { useState } from "react";
import { IssueCertificatePanel } from "@/components/certificates/issue-certificate-panel";
import { ContextualError } from "@/components/common/contextual-error";
import { type Column, DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { RangePager } from "@/components/common/range-pager";
import { SplitButton } from "@/components/common/split-button";
import { StatusBadge } from "@/components/common/status-badge";
import { ActivityExportPanel } from "@/components/exports/activity-export-panel";
import { PresenceExportPanel } from "@/components/exports/presence-export-panel";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { apiDownload } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import {
  type CertificateParticipant,
  certificatesApi,
  defaultParticipantStatus,
  type ParticipantStatus,
} from "@/lib/certificates";
import type { SortKey } from "@/lib/data-table";
import { useLocale } from "@/lib/i18n";
import { personCertificatesHref } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import { CertificatesMenu } from "./certificates-menu";

const personName = (person: CertificateParticipant) =>
  [person.name, person.surname].filter(Boolean).join(" ") || `#${person.userId}`;

function AwardStatus({ eligibility }: Pick<CertificateParticipant, "eligibility">) {
  const { t } = useLocale();
  if (eligibility.approval)
    return <span className="text-sm">{t("certificateManuallyApproved")}</span>;
  if (eligibility.eligible)
    return <span className="text-sm">{t("certificateAutomaticApproval")}</span>;
  if (eligibility.reviewRequired)
    return <StatusBadge tone="warning">{t("certificateAwaitingReview")}</StatusBadge>;
  return (
    <span className="text-muted-foreground text-sm">{t("certificateUnavailableByPolicy")}</span>
  );
}

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 300;

/** #1083. The filters survive opening a record and coming back. */
export function AttendanceCertificatesTab({ nav }: { nav: React.ReactNode }) {
  const { t } = useLocale();
  const canExport = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canExportActivities = useCan(CAPABILITIES.EXPORTS_RUN);
  const [activityExportOpen, setActivityExportOpen] = useState(false);
  const [presenceExportOpen, setPresenceExportOpen] = useState(false);
  const [search, setSearch] = usePersistedState("certificates-list:q", "");
  const [university, setUniversity] = usePersistedState("certificates-list:university", "");
  const [chosenStatus, setStatus] = usePersistedState<ParticipantStatus | null>(
    "certificates-list:status",
    null,
  );
  const [sort, setSort] = usePersistedState<SortKey[]>("certificates-list:sort", []);
  const [offset, setOffset] = usePersistedState("certificates-list:offset", 0);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  // Chosen once from the first page so typing a search never flips the tab under the user.
  const [autoStatus, setAutoStatus] = useState<ParticipantStatus | null>(null);
  const status = chosenStatus ?? autoStatus ?? "review";
  const filterKey = JSON.stringify([q, university, status, sort]);
  const [trackedFilters, setTrackedFilters] = useState(filterKey);
  if (trackedFilters !== filterKey) {
    setTrackedFilters(filterKey);
    setOffset(0);
  }
  const roster = usePagedResource(
    ["certificate-participants", q, university, status, sort, offset],
    (signal) =>
      certificatesApi.participants(
        {
          q,
          universityId: university ? Number(university) : undefined,
          status,
          sort,
          limit: PAGE_SIZE,
          offset,
        },
        signal,
      ),
  );
  const page = roster.data;
  if (page && autoStatus === null) setAutoStatus(defaultParticipantStatus(page.counts));
  const people = page?.items ?? [];
  const universities = page?.universities ?? [];
  const statusOptions = [
    { value: "review", label: t("certificateAwaitingReview") },
    { value: "approved", label: t("certificateApprovedParticipants") },
    { value: "participated", label: t("certificateActualParticipants") },
    { value: "all", label: t("certificateAllParticipants") },
  ].map((option) => ({
    ...option,
    count: page?.counts[option.value as ParticipantStatus],
  }));
  async function download(format: "general" | "udc") {
    setExporting(true);
    setError(null);
    try {
      const query = new URLSearchParams({ format });
      if (university) query.set("universityId", university);
      await apiDownload(
        `/api/certificates/participants/export.csv?${query}`,
        `attendance-${format}.csv`,
      );
    } catch (err) {
      setError(apiErrorText(err, t, t("couldNotLoadCertificates")));
    } finally {
      setExporting(false);
    }
  }
  const columns: Column<CertificateParticipant>[] = [
    {
      id: "name",
      header: t("columnUser"),
      className: "type-row-title",
      cell: personName,
      sortable: true,
    },
    {
      id: "university",
      header: t("certificateUniversity"),
      attribute: (p) => p.universityName,
      cell: (p) => p.universityName,
      sortable: true,
    },
    {
      id: "measured",
      header: t("certificateMeasuredHours"),
      align: "right",
      cell: (p) => <span className="tabular-nums">{p.eligibility.hours}</span>,
      sortable: true,
    },
    {
      id: "certified",
      header: t("certificateCertifiedHours"),
      align: "right",
      cell: (p) => <span className="tabular-nums">{p.eligibility.certifiedHours}</span>,
      sortable: true,
    },
    {
      id: "status",
      header: t("statusColumn"),
      cell: (p) => <AwardStatus eligibility={p.eligibility} />,
    },
  ];
  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("users")}
        nav={nav}
        secondaryActions={<CertificatesMenu />}
        primaryAction={<IssueCertificatePanel variant="default" onIssued={roster.reload} />}
      />
      <div className="space-y-4">
        <ListToolbar
          search={{
            id: "certificate-search",
            label: t("certificateSearchParticipants"),
            value: search,
            onValueChange: setSearch,
          }}
          filters={[
            {
              id: "status",
              label: t("statusColumn"),
              icon: SealCheckIcon,
              type: "single",
              value: status,
              resetValue: "all",
              onChange: (value) => setStatus(value as ParticipantStatus),
              options: statusOptions,
            },
            {
              id: "university",
              label: t("certificateUniversity"),
              icon: BuildingsIcon,
              type: "single",
              value: university,
              resetValue: "",
              onChange: setUniversity,
              options: universities.map((u) => ({ value: String(u.id), label: u.name })),
            },
          ]}
          actions={
            (canExport || canExportActivities) && (
              <SplitButton
                loading={exporting}
                onClick={() => (canExport ? void download("general") : setActivityExportOpen(true))}
                menuLabel={t("otherExports")}
                menuClassName="max-w-80"
                menu={
                  canExport && (
                    <>
                      <DropdownMenuItem onSelect={() => void download("udc")}>
                        {t("certificateUdcCsv")}
                      </DropdownMenuItem>
                      <p className="px-2 py-1.5 type-meta text-pretty">
                        {t("certificateExportScope")}
                      </p>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => setPresenceExportOpen(true)}>
                        {t("presenceExportTitle")}
                      </DropdownMenuItem>
                      {canExportActivities && (
                        <DropdownMenuItem onSelect={() => setActivityExportOpen(true)}>
                          {t("activityAttendanceExport")}
                        </DropdownMenuItem>
                      )}
                    </>
                  )
                }
              >
                <DownloadSimpleIcon aria-hidden="true" />
                {t(canExport ? "export" : "activityAttendanceExport")}
              </SplitButton>
            )
          }
        />
        {canExport && (
          <PresenceExportPanel open={presenceExportOpen} onOpenChange={setPresenceExportOpen} />
        )}
        {canExportActivities && (
          <ActivityExportPanel open={activityExportOpen} onOpenChange={setActivityExportOpen} />
        )}
        {error && <ContextualError message={error} />}
        <DataTable
          label={t("certificates")}
          hideConstantColumns
          columns={columns}
          data={people}
          getRowId={(p) => String(p.userId)}
          getRowHref={(p) => personCertificatesHref(p.userId)}
          renderMobileRow={(p) => (
            <MobileLinkRow title={personName(p)} href={personCertificatesHref(p.userId)}>
              {p.universityName && <span>{p.universityName}</span>}
              <span className="tabular-nums">
                {t("certificateMeasuredHours")}: {p.eligibility.hours}
              </span>
              {p.eligibility.certifiedHours !== null && (
                <span className="tabular-nums">
                  {t("certificateCertifiedHours")}: {p.eligibility.certifiedHours}
                </span>
              )}
              <AwardStatus eligibility={p.eligibility} />
            </MobileLinkRow>
          )}
          loading={roster.initialLoading}
          empty={{ title: t("noPeopleYet"), art: "contacts" }}
          sort={sort}
          onSortChange={setSort}
          error={
            roster.error
              ? {
                  title: t("couldNotLoadCertificates"),
                  cause: roster.error,
                  onRetry: roster.reload,
                }
              : undefined
          }
        />
        <RangePager
          offset={offset}
          pageSize={PAGE_SIZE}
          total={page?.total ?? 0}
          onOffsetChange={setOffset}
        />
      </div>
    </PageLayout>
  );
}
