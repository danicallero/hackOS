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
import { Modal } from "@/components/common/modal";
import { RangePager } from "@/components/common/range-pager";
import { Spinner } from "@/components/common/spinner";
import { AttendanceEvidenceExports } from "@/components/exports/attendance-evidence-exports";
import { PresenceTimeline } from "@/components/logistics/presence-timeline";
import { Button } from "@/components/ui/button";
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

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 300;

/** #1083: review awards against all evidence; university exports share the same hours. */
export function AttendanceCertificatesTab() {
  const { t } = useLocale();
  const canExport = useCan(CAPABILITIES.LOGISTICS_STATS);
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
      cell: (p) => (
        <Button variant="link" onClick={() => setPerson(p)}>
          {[p.name, p.surname].filter(Boolean).join(" ")}
        </Button>
      ),
      sortable: true,
    },
    {
      id: "university",
      header: t("certificateUniversity"),
      cell: (p) => p.universityName ?? "—",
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
      cell: (p) => <span className="tabular-nums">{p.eligibility.certifiedHours ?? "—"}</span>,
      sortable: true,
    },
    {
      id: "status",
      header: t("statusColumn"),
      cell: (p) =>
        t(
          p.eligibility.approval
            ? "certificateManuallyApproved"
            : p.eligibility.eligible
              ? "certificateAutomaticApproval"
              : p.eligibility.reviewRequired
                ? "certificateAwaitingReview"
                : "certificateUnavailableByPolicy",
        ),
    },
  ];
  return (
    <div className="space-y-5">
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
          canExport && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={exporting}
                onClick={() => void download("general")}
              >
                <DownloadSimpleIcon />
                {t("certificateAttendanceCsv")}
              </Button>
              <Button variant="outline" disabled={exporting} onClick={() => void download("udc")}>
                <DownloadSimpleIcon />
                {t("certificateUdcCsv")}
              </Button>
            </div>
          )
        }
      />
      <div className="flex flex-wrap gap-2">
        <AttendanceEvidenceExports />
        <IssueCertificateDialog onIssued={roster.reload} />
      </div>
      {error && <ContextualError message={error} />}
      <p className="text-sm text-muted-foreground">{t("certificateExportScope")}</p>
      <DataTable
        columns={columns}
        data={people}
        getRowId={(p) => String(p.userId)}
        loading={roster.initialLoading}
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
        title={person ? [person.name, person.surname].filter(Boolean).join(" ") : t("certificates")}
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
      <div role="status">
        <Spinner className="size-6" />
      </div>
    );
  return <PresenceTimeline data={evidence.data} />;
}
