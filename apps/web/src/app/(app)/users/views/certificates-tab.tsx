"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { useState } from "react";
import { CertificatesPanel } from "@/components/certificates/certificates-panel";
import { IssueCertificateDialog } from "@/components/certificates/issue-certificate-dialog";
import { ContextualError } from "@/components/common/contextual-error";
import { type Column, DataTable, type SortKey } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { Modal } from "@/components/common/modal";
import { RangePager } from "@/components/common/range-pager";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { ActivityExportPanel } from "@/components/exports/activity-export-panel";
import { PresenceExportPanel } from "@/components/exports/presence-export-panel";
import { PresenceTimeline } from "@/components/logistics/presence-timeline";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useServerResource } from "@/hooks/use-server-resource";
import { api, apiDownload } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import {
  type CertificateParticipant,
  certificatesApi,
  defaultParticipantStatus,
  type ParticipantStatus,
} from "@/lib/certificates";
import { useLocale } from "@/lib/i18n";
import type { PresenceTimelineData } from "@/lib/logistics";
import { useCan } from "@/lib/session";

const personName = (person: CertificateParticipant) =>
  [person.name, person.surname].filter(Boolean).join(" ") || `#${person.userId}`;

function AwardStatus({ eligibility }: Pick<CertificateParticipant, "eligibility">) {
  const { t } = useLocale();
  if (eligibility.approval)
    return <StatusBadge tone="success">{t("certificateManuallyApproved")}</StatusBadge>;
  if (eligibility.eligible)
    return <StatusBadge tone="success">{t("certificateAutomaticApproval")}</StatusBadge>;
  if (eligibility.reviewRequired)
    return <StatusBadge tone="warning">{t("certificateAwaitingReview")}</StatusBadge>;
  return <StatusBadge>{t("certificateUnavailableByPolicy")}</StatusBadge>;
}

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 300;

/** #1083: review awards against all evidence; university exports share the same hours. */
export function AttendanceCertificatesTab() {
  const { t } = useLocale();
  const canExport = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canExportActivities = useCan(CAPABILITIES.EXPORTS_RUN);
  const [activityExportOpen, setActivityExportOpen] = useState(false);
  const [presenceExportOpen, setPresenceExportOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [university, setUniversity] = useState("");
  const [chosenStatus, setStatus] = useState<ParticipantStatus | null>(null);
  const [sort, setSort] = useState<SortKey[]>([]);
  const [offset, setOffset] = useState(0);
  const [person, setPerson] = useState<CertificateParticipant | null>(null);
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
      className: "font-medium",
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
          <div className="flex flex-wrap gap-2">
            {(canExport || canExportActivities) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" loading={exporting}>
                    <DownloadSimpleIcon aria-hidden="true" />
                    {t("exportCsv")}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-w-80">
                  {canExport && (
                    <>
                      <DropdownMenuItem onSelect={() => void download("general")}>
                        {t("certificateAttendanceCsv")}
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void download("udc")}>
                        {t("certificateUdcCsv")}
                      </DropdownMenuItem>
                      <p className="text-muted-foreground px-2 py-1.5 text-xs text-pretty">
                        {t("certificateExportScope")}
                      </p>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => setPresenceExportOpen(true)}>
                        {t("presenceExportTitle")}
                      </DropdownMenuItem>
                    </>
                  )}
                  {canExport && canExportActivities && <DropdownMenuSeparator />}
                  {canExportActivities && (
                    <DropdownMenuItem onSelect={() => setActivityExportOpen(true)}>
                      {t("activityAttendanceExport")}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <IssueCertificateDialog onIssued={roster.reload} />
          </div>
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
        hideConstantColumns
        columns={columns}
        data={people}
        getRowId={(p) => String(p.userId)}
        onRowClick={setPerson}
        renderMobileRow={(p) => (
          <MobileLinkRow title={personName(p)} onOpen={() => setPerson(p)}>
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
        empty={{ title: t("nothingToShow"), art: "diploma" }}
        sort={sort}
        onSortChange={setSort}
        error={
          roster.error
            ? {
                message: apiErrorText(roster.error, t, t("couldNotLoadCertificates")),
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
      <Modal
        open={person !== null}
        onOpenChange={(open) => !open && setPerson(null)}
        size="xl"
        title={person ? personName(person) : t("certificates")}
      >
        {person && (
          // On wide screens each column scrolls on its own, so the documents
          // never wait for the evidence list to reach its end.
          <div className="grid gap-6 lg:h-[min(70dvh,52rem)] lg:grid-cols-[minmax(0,1fr)_26rem]">
            <div className="min-h-0 lg:overflow-y-auto lg:overscroll-contain">
              <CertificateEvidence key={person.userId} userId={person.userId} />
            </div>
            <div className="min-h-0 lg:overflow-y-auto lg:overscroll-contain">
              <CertificatesPanel
                key={`award-${person.userId}`}
                staffUserId={person.userId}
                onChanged={roster.reload}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function CertificateEvidence({ userId }: { userId: number }) {
  const { t } = useLocale();
  const evidence = useServerResource(["certificate-evidence", userId], () =>
    api.get<PresenceTimelineData>(`/api/users/${userId}/certificate-evidence`),
  );
  if (evidence.error)
    return (
      <ContextualError
        message={apiErrorText(evidence.error, t, t("couldNotLoadCertificates"))}
        onRetry={evidence.reload}
      />
    );
  if (!evidence.data)
    return (
      <SkeletonRegion>
        <SkeletonRows rows={3} compact />
      </SkeletonRegion>
    );
  return <PresenceTimeline compact data={evidence.data} />;
}
