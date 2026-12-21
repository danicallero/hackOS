"use client";

// Submitted responses (H13/H14): filtering, review, scoring and decisions.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { ChecksIcon } from "@phosphor-icons/react/dist/csr/Checks";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { ExportIcon } from "@phosphor-icons/react/dist/csr/Export";
import { FileTextIcon } from "@phosphor-icons/react/dist/csr/FileText";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApplicationExportPanel } from "@/components/applications/application-export-panel";
import {
  DecisionChoiceItems,
  ReturnToDraftItems,
} from "@/components/applications/decision-choices";
import { ReviewModal } from "@/components/applications/review-modal";
import { ActionGroup } from "@/components/common/action-group";
import { AlertModal } from "@/components/common/alert-modal";
import { DataTable, type SortKey } from "@/components/common/data-table";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PlainButton } from "@/components/common/plain-button";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useHeldList } from "@/hooks/use-held-list";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { api, apiDownload, isNotFoundError, parseExportFailures } from "@/lib/api";
import { apiErrorText, errorText } from "@/lib/api-error-text";
import {
  type ApplicationWorkspace,
  applicationStatusLabel,
  statusesForWorkspace,
} from "@/lib/application-workflow";
import type { FormSection, TemplateField } from "@/lib/applications";
import { pickText, useLocale } from "@/lib/i18n";
import { useCan, useMe } from "@/lib/session";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { cn } from "@/lib/utils";
import { type BatchResponse, groupSkips, runChunkedBatch, skipReasonText } from "./chunked-batch";
import { buildResponseColumns, ResponseStatus } from "./response-columns";
import type { SharedResponseFilters } from "./response-filters";
import {
  fetchRowsByIds,
  getResponseCounts,
  getResponseIds,
  hasActiveResponseFilters,
  listResponsePage,
  mergePageSelection,
  orderSelection,
  RESPONSES_PAGE_SIZE,
  type ResponseQuery,
  responseQueryString,
} from "./response-query";
import { ScoreSelection } from "./score-selection";
import { useCatalogueNames } from "./use-catalogue-names";
import { useResponseSelection } from "./use-response-selection";

interface ExportFileFailure {
  responseId: number;
  userId: number;
  email: string;
}

interface ExportFailuresState {
  fieldKey: string;
  fieldLabel: string;
  total: number;
  items: ExportFileFailure[];
}

const SEARCH_DEBOUNCE_MS = 300;

export function ResponsesTab({
  id,
  template,
  sections,
  askShirtSize,
  askFoodIntolerances,
  reviewHiddenFields,
  onStandardViewSaved,
  workspace,
  shared,
  onSendTarget,
  reloadToken = 0,
}: {
  id: number;
  template: TemplateField[] | null;
  sections: FormSection[];
  askShirtSize: boolean;
  askFoodIntolerances: boolean;
  reviewHiddenFields: string[];
  onStandardViewSaved: () => void;
  workspace: ApplicationWorkspace;
  shared: SharedResponseFilters;
  /** Outbox: the wave the header's send button would send, null until its count loads. */
  /** Bumped by the page after sending a wave so the list reloads. */
  reloadToken?: number;
  onSendTarget?: (
    target: { wave: number; count: number; waves: number[]; numbered: boolean } | null,
  ) => void;
}) {
  const { t, language } = useLocale();
  const me = useMe();
  const isMobile = useIsMobile();
  const canDecide = useCan(CAPABILITIES.APPLICATIONS_DECIDE);
  const canExportFiles = useCan(CAPABILITIES.EXPORTS_RUN);
  const fileFields = useMemo(() => (template ?? []).filter((f) => f.kind === "file"), [template]);
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const { selectedId, setSelectedId } = useResponseSelection();
  const { search, setSearch, answerFilters, setAnswerFilters, dietaryFilter, setDietaryFilter } =
    shared;
  const [myReviewFilter, setMyReviewFilter] = useState<string[]>([]);
  const [sort, setSort] = useState<SortKey[]>([]);
  const [offset, setOffset] = useState(0);
  const [selectedWave, setSelectedWave] = useState<number | null>(null);
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const { intolerances } = useFoodIntolerances();
  const scopeStatuses = useMemo(() => statusesForWorkspace(workspace), [workspace]);
  const facetKeys = useMemo(
    () => [
      ...(askShirtSize ? ["shirt_size"] : []),
      ...(askFoodIntolerances ? ["food_intolerances"] : []),
      ...(template ?? [])
        .filter(
          (field) =>
            field.kind !== "file" &&
            field.kind !== "images" &&
            field.key !== "food_intolerances" &&
            field.key !== "shirt_size",
        )
        .map((field) => field.key),
    ],
    [askShirtSize, askFoodIntolerances, template],
  );
  // Option counts follow the search over the workspace's whole set, not the page.
  const countsQuery = useMemo<ResponseQuery>(
    () => ({
      statuses: scopeStatuses,
      wave: null,
      search: debouncedSearch,
      myReview: [],
      dietary: [],
      answers: {},
      sort: null,
    }),
    [scopeStatuses, debouncedSearch],
  );
  const { data: counts, refetch: refetchCounts } = useLiveQuery(
    (signal) => getResponseCounts(id, countsQuery, facetKeys, signal),
    domainScope(SSE_TOPICS.APPLICATIONS),
    [EVENTS.DOMAIN_CHANGED],
    {
      resourceKey: [
        "applications",
        id,
        "response-counts",
        responseQueryString(countsQuery, { facets: facetKeys.join(",") }),
      ],
    },
  );
  const facetValues = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(counts?.facets ?? {}).map(([key, values]) => [key, Object.keys(values)]),
      ),
    [counts],
  );
  const catalogueNames = useCatalogueNames(facetValues, template);
  const [decisionStatusOverrides, setDecisionStatusOverrides] = useState<Record<number, string>>(
    {},
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [waveBusy, setWaveBusy] = useState(false);
  const [decideOpen, setDecideOpen] = useState(false);
  const [waveMenuOpen, setWaveMenuOpen] = useState(false);
  const activeWave = counts?.active_decision_wave ?? 1;
  const waves = useMemo(
    () =>
      [...new Set([activeWave, ...(counts?.waves ?? []).map((entry) => entry.wave)])].sort(
        (a, b) => a - b,
      ),
    [activeWave, counts],
  );
  const wave = selectedWave !== null && waves.includes(selectedWave) ? selectedWave : activeWave;
  const numberedWaves = waves.length > 1 || activeWave > 1;
  const waveCount = (number: number) =>
    counts?.waves.find((entry) => entry.wave === number)?.count ?? 0;
  const query = useMemo<ResponseQuery>(
    () => ({
      statuses: statusFilter.length > 0 ? statusFilter : scopeStatuses,
      wave: workspace === "outbox" ? wave : null,
      search: debouncedSearch,
      myReview: myReviewFilter,
      dietary: dietaryFilter,
      answers: answerFilters,
      sort: sort[0] ?? null,
    }),
    [
      statusFilter,
      scopeStatuses,
      workspace,
      wave,
      debouncedSearch,
      myReviewFilter,
      dietaryFilter,
      answerFilters,
      sort,
    ],
  );
  // Any change to the filtered or sorted set starts again from the first page.
  const filterKey = responseQueryString(query);
  const [trackedFilterKey, setTrackedFilterKey] = useState(filterKey);
  if (trackedFilterKey !== filterKey) {
    setTrackedFilterKey(filterKey);
    setOffset(0);
  }
  const pageOffset = trackedFilterKey === filterKey ? offset : 0;
  // Soft, in-place refresh when a response changes (submitted, reviewed,
  // decided) elsewhere. A failed background refetch keeps the table and the
  // reviewer's selection (#1012).
  const {
    data: responsesData,
    error,
    loading,
    stale,
    refetch: refetchPage,
  } = useLiveQuery(
    (signal) => listResponsePage(id, query, pageOffset, signal),
    domainScope(SSE_TOPICS.APPLICATIONS),
    [EVENTS.DOMAIN_CHANGED],
    {
      enabled: workspace !== "outbox" || counts !== null,
      resourceKey: [
        "applications",
        id,
        "responses",
        responseQueryString(query, { limit: RESPONSES_PAGE_SIZE, offset: pageOffset }),
      ],
    },
  );
  const rows = useMemo(() => responsesData?.responses ?? [], [responsesData]);
  const total = responsesData?.total ?? 0;
  const hasLoaded = responsesData !== null;
  // The open response can sit on another page than the table shows.
  const { data: rowResult, refetch: refetchRow } = useLiveQuery(
    (signal) =>
      fetchRowsByIds(id, [selectedId as number], signal).then((found) => ({
        id: selectedId as number,
        row: found[0] ?? null,
      })),
    domainScope(SSE_TOPICS.APPLICATIONS),
    [EVENTS.DOMAIN_CHANGED],
    { enabled: selectedId !== null, resourceKey: ["applications", id, "response-row", selectedId] },
  );
  // H12, H55: a reviewed response keeps its row after the decision moves it elsewhere.
  const held = useHeldList(rows, (row) => row.id, {
    scope: `${filterKey}:${pageOffset}`,
    reading: selectedId === null ? null : String(selectedId),
    source: rowResult?.row ? [rowResult.row] : undefined,
  });
  const refetch = useCallback(() => {
    refetchPage();
    refetchCounts();
    if (selectedId !== null) refetchRow();
  }, [refetchPage, refetchCounts, refetchRow, selectedId]);
  const loadError =
    error && (responsesData === null || isNotFoundError(error))
      ? apiErrorText(error, t, t("couldNotLoadResponses"))
      : null;
  // A new snapshot clears optimistic decisions and keeps the reviewer's selection (#1012).
  const [syncedResponses, setSyncedResponses] = useState(responsesData);
  if (responsesData !== syncedResponses) {
    setSyncedResponses(responsesData);
    setDecisionStatusOverrides({});
  }
  const [exportOpen, setExportOpen] = useState(false);
  const exportTriggerRef = useRef<HTMLButtonElement>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [confirmBatchRevoke, setConfirmBatchRevoke] = useState(false);
  const [confirmBatchResend, setConfirmBatchResend] = useState(false);
  const [confirmBatchReaccept, setConfirmBatchReaccept] = useState(false);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [panelExporting, setPanelExporting] = useState(false);
  const [exportFailures, setExportFailures] = useState<ExportFailuresState | null>(null);

  const lastReload = useRef(reloadToken);
  useEffect(() => {
    if (lastReload.current === reloadToken) return;
    lastReload.current = reloadToken;
    void refetch();
  }, [reloadToken, refetch]);
  const hasPending = (number: number) => waveCount(number) > 0;
  const pendingInWave = waveCount(wave);
  useEffect(() => {
    if (workspace !== "outbox" || !onSendTarget) return;
    onSendTarget(counts ? { wave, count: pendingInWave, waves, numbered: numberedWaves } : null);
    return () => onSendTarget(null);
  }, [workspace, onSendTarget, counts, wave, pendingInWave, waves, numberedWaves]);
  const countFacet = (key: string, value: string) => counts?.facets[key]?.[value] ?? 0;
  const filtersActive = hasActiveResponseFilters(query, statusFilter);

  // Keep the table snapshot stable while a response modal is open: accepting a
  // review moves it out of this workspace, and the reviewer should still be
  // able to navigate the familiar set and use undo.
  const reloadUnlessModalOpen = () => {
    if (selectedId === null) refetch();
  };

  const fetchedRow = rowResult?.id === selectedId ? rowResult.row : undefined;
  const selected = useMemo(() => {
    const row = fetchedRow ?? rows.find((r) => r.id === selectedId);
    if (!row) return null;
    const status = decisionStatusOverrides[row.id];
    return status && status !== row.status ? { ...row, status } : row;
  }, [decisionStatusOverrides, fetchedRow, rows, selectedId]);
  const { open: reviewOpen, value: reviewed, key: reviewKey } = useOverlayPresence(selected);
  const responseMissing = selectedId !== null && fetchedRow === null && !selected;
  // Prev/next walk the filtered set as it was when the response opened, in that
  // order and across pages. A score, a decision or a status change must not
  // drop the person from it or reorder it under the reviewer; it is released
  // only when the modal closes.
  const [navigationIds, setNavigationIds] = useState<number[] | null>(null);
  useEffect(() => {
    if (selectedId === null) {
      setNavigationIds(null);
      return;
    }
    if (navigationIds !== null) return;
    let active = true;
    getResponseIds(id, query).then(
      (ids) => {
        if (active) setNavigationIds(ids);
      },
      (err) => {
        if (active) toast.error(apiErrorText(err, t, t("couldNotLoadResponses")));
      },
    );
    return () => {
      active = false;
    };
  }, [selectedId, navigationIds, id, query, t]);
  const selectedIndex = navigationIds?.indexOf(selectedId ?? -1) ?? -1;

  const columns = buildResponseColumns({ t, language, meId: me?.id, workspace });

  function fileLabel(field: TemplateField) {
    const label = pickText(field.label, language).trim();
    return label && label !== field.key && !/^field_\d+$/.test(label)
      ? label
      : t("exportMenuAttachment", { number: fileFields.indexOf(field) + 1 });
  }

  // Downloads via fetch (not a plain <a href>) so the x-export-file-failures
  // response header can be read and surfaced: browsers give JS no way to
  // inspect headers of a navigation-triggered download (H56 follow-up: report
  // + let staff manually handle failures).
  async function exportField(field: TemplateField, scope: "all" | "shared") {
    setExportingKey(`${field.key}:${scope}`);
    try {
      const headers = await apiDownload(
        `/api/applications/${id}/fields/${encodeURIComponent(field.key)}/files.zip?scope=${scope}`,
        `${field.key}-${scope}.zip`,
      );
      const failures = parseExportFailures<{ total: number; items: ExportFileFailure[] }>(headers);
      if (failures) {
        setExportFailures({
          fieldKey: field.key,
          fieldLabel: fileLabel(field),
          total: failures.total,
          items: failures.items,
        });
        toast.error(t("exportFilesFailedToast", { count: failures.total }), t("exportFiles"));
      } else {
        toast.success(t("exportFilesDownloaded"), { compactTitle: t("exportFiles") });
      }
    } catch (err) {
      toast.error(errorText(err, t, t("exportFailed")), t("exportFiles"));
    } finally {
      setExportingKey(null);
    }
  }

  async function batchAction(label: string, path: string, extra: Record<string, unknown> = {}) {
    setBatchBusy(true);
    // Send in the table's order so that, when capacity runs out, the rows staff
    // ranked first are the ones processed first (H14).
    let ids: number[];
    try {
      ids = orderSelection([...selectedIds].map(Number), await getResponseIds(id, query));
    } catch (err) {
      toast.error(apiErrorText(err, t, t("batchActionFailed")), t("toastDecisions"));
      setBatchBusy(false);
      return;
    }
    const result = await runChunkedBatch(ids, (response_ids) =>
      api.post<BatchResponse>(
        path,
        { ...extra, response_ids },
        {
          headers: { "Idempotency-Key": crypto.randomUUID() },
        },
      ),
    );
    const names = new Map<number, string>();
    if (result.skipped.length > 0) {
      const found = await fetchRowsByIds(
        id,
        result.skipped.map((item) => item.id),
      ).catch(() => []);
      for (const row of found) names.set(row.id, row.name ?? row.email);
    }
    const skipped = result.skipped.map((item) => ({
      id: item.id,
      reason: skipReasonText(item.code, t),
      applicant: names.get(item.id) ?? `#${item.id}`,
    }));
    // Rows a failed chunk never reached stay selected so staff can retry them.
    setSelectedIds(new Set(result.unsent.map(String)));
    reloadUnlessModalOpen();
    if (result.error) {
      toast.error(apiErrorText(result.error, t, t("batchActionFailed")), t("toastDecisions"));
    } else if (skipped.length === 0) {
      toast.success(label, { compactTitle: t("toastDecisions") });
    } else {
      const reasons = groupSkips(skipped)
        .map((group) => `${group.applicants.join(", ")}: ${group.reason}`)
        .join("; ");
      toast.error(`${t("batchSkippedTitle", { count: skipped.length })}. ${reasons}`, label);
    }
    setBatchBusy(false);
  }

  // The export offers what the person is looking at: the selection, else a filtered list.
  const [exportIds, setExportIds] = useState<number[] | undefined>(undefined);
  async function openExport() {
    const scopeTotal = Object.values(counts?.statuses ?? {}).reduce((sum, n) => sum + n, 0);
    try {
      if (selectedIds.size > 0) setExportIds([...selectedIds].map(Number));
      else if (total > 0 && total < scopeTotal) setExportIds(await getResponseIds(id, query));
      else setExportIds(undefined);
      setExportOpen(true);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("exportFailed")), t("export"));
    }
  }

  async function selectAllMatching() {
    try {
      setSelectedIds(new Set((await getResponseIds(id, query)).map(String)));
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotLoadResponses")));
    }
  }

  const findScoreMatches = useCallback(
    (op: "gt" | "lt" | "eq", value: number) =>
      getResponseIds(id, { ...query, score: { op, value } }),
    [id, query],
  );

  async function changeActiveWave(destination?: number, remove = false) {
    setWaveBusy(true);
    try {
      await api.post(
        `/api/applications/${id}/decision-waves${remove ? "/delete" : destination === undefined ? "" : "/activate"}`,
        { active_wave: activeWave, ...(destination === undefined ? {} : { wave: destination }) },
        { headers: { "Idempotency-Key": crypto.randomUUID() } },
      );
      setSelectedIds(new Set());
      setSelectedWave(null);
    } catch (error) {
      toast.error(
        apiErrorText(
          error,
          t,
          t(
            remove
              ? "decisionWaveDeleteFailed"
              : destination === undefined
                ? "decisionWaveCreateFailed"
                : "decisionWaveActivateFailed",
          ),
        ),
      );
    } finally {
      void refetch();
      setWaveBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <ListToolbar
        scopeSelector={
          workspace === "outbox" && counts && numberedWaves ? (
            <DropdownMenu open={waveMenuOpen} onOpenChange={setWaveMenuOpen}>
              <DropdownMenuTrigger asChild>
                <PlainButton
                  type="button"
                  aria-label={t("decisionWaves")}
                  disabled={waveBusy}
                  className="inline-flex h-control items-center gap-(--space-related) rounded-surface bg-secondary p-1 type-label outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                >
                  <span className="inline-flex h-full items-center gap-(--space-related) rounded-control bg-background px-2 text-foreground shadow-floating">
                    {/* Every wave's label stacked invisibly keeps the width fixed. */}
                    <span className="inline-grid">
                      {waves.map((number) => (
                        <span
                          key={number}
                          aria-hidden={number !== wave}
                          className={cn("col-start-1 row-start-1", number !== wave && "invisible")}
                        >
                          {t("decisionWave", { wave: number })}
                        </span>
                      ))}
                    </span>
                    <CaretDownIcon aria-hidden="true" className="size-4" />
                  </span>
                </PlainButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="min-w-(--radix-dropdown-menu-trigger-width)"
              >
                {waves.map((number) => {
                  const canRemove =
                    canDecide && number === activeWave && waves.length > 1 && !hasPending(number);
                  return (
                    <DropdownMenuItem
                      key={number}
                      className={number === wave ? "bg-accent font-medium" : undefined}
                      onSelect={() => {
                        setSelectedWave(number);
                        setSelectedIds(new Set());
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "ArrowRight" && canDecide && number !== activeWave) {
                          event.preventDefault();
                          void changeActiveWave(number);
                        }
                      }}
                    >
                      {t("decisionWave", { wave: number })}
                      {canDecide &&
                        number === activeWave &&
                        waves.length > 1 &&
                        !hasPending(number) && (
                          <PlainButton
                            type="button"
                            tabIndex={-1}
                            aria-label={t("deleteDecisionWave", { wave: number })}
                            title={t("deleteDecisionWave", { wave: number })}
                            disabled={batchBusy || waveBusy}
                            className="ml-auto rounded-control p-0.5 text-muted-foreground hover:text-destructive"
                            onPointerDown={(event) => event.stopPropagation()}
                            onPointerUp={(event) => event.stopPropagation()}
                            onClick={(event) => {
                              event.stopPropagation();
                              setWaveMenuOpen(false);
                              void changeActiveWave(number, true);
                            }}
                          >
                            <TrashIcon aria-hidden="true" />
                          </PlainButton>
                        )}
                      {canDecide ? (
                        <PlainButton
                          type="button"
                          tabIndex={-1}
                          aria-label={t("activateDecisionWave", { wave: number })}
                          aria-pressed={number === activeWave}
                          title={t("activateDecisionWave", { wave: number })}
                          disabled={batchBusy || waveBusy}
                          className={cn(
                            "rounded-control p-0.5 text-muted-foreground hover:text-foreground aria-pressed:text-primary",
                            canRemove ? "ml-1" : "ml-auto",
                          )}
                          onPointerDown={(event) => event.stopPropagation()}
                          onPointerUp={(event) => event.stopPropagation()}
                          onClick={(event) => {
                            event.stopPropagation();
                            setWaveMenuOpen(false);
                            if (number !== activeWave) void changeActiveWave(number);
                          }}
                        >
                          <StarIcon
                            aria-hidden="true"
                            weight={number === activeWave ? "fill" : "regular"}
                          />
                        </PlainButton>
                      ) : (
                        number === activeWave && (
                          <StarIcon aria-hidden="true" weight="fill" className="ml-auto" />
                        )
                      )}
                    </DropdownMenuItem>
                  );
                })}
                {canDecide && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={batchBusy || waveBusy}
                      onSelect={() => void changeActiveWave()}
                    >
                      <PlusIcon aria-hidden="true" />
                      {t("newDecisionWave")}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : undefined
        }
        feedback={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span
              role="status"
              aria-live="polite"
              className="text-muted-foreground text-xs tabular-nums"
            >
              {filtersActive && t("tableResultCount", { count: total })}
            </span>
            {(workspace === "review" || workspace === "waitlist") && canDecide && numberedWaves && (
              <span className="text-muted-foreground text-xs">
                {t("reviewActiveDecisionWave", { wave: activeWave })}
              </span>
            )}
          </div>
        }
        search={{
          id: "response-search",
          label: t("searchResponses"),
          placeholder: t(isMobile ? "searchResponses" : "searchApplicantsOrReviews"),
          value: search,
          onValueChange: (value) => {
            setSearch(value);
            setSelectedIds(new Set());
          },
        }}
        filters={[
          {
            id: "status",
            label: t("statusColumn"),
            icon: ChecksIcon,
            type: "multiple",
            value: statusFilter,
            onChange: (value) => {
              setStatusFilter(value);
              setSelectedIds(new Set());
            },
            options: statusesForWorkspace(workspace).map((status) => ({
              value: status,
              label: applicationStatusLabel(status, t),
              count: counts?.statuses[status] ?? 0,
            })),
          },
          {
            id: "my-review",
            label: t("yourReview"),
            icon: ChecksIcon,
            type: "multiple",
            value: myReviewFilter,
            onChange: (value) => {
              setMyReviewFilter(value);
              setSelectedIds(new Set());
            },
            options: [
              { value: "pending", label: t("notReviewedByYou") },
              { value: "reviewed", label: t("reviewedByYou") },
            ],
          },
          ...(askShirtSize
            ? [
                {
                  id: "shirt-size",
                  label: t("shirtSize"),
                  icon: FileTextIcon,
                  type: "multiple" as const,
                  value: answerFilters.shirt_size ?? [],
                  onChange: (value: string[]) => {
                    setAnswerFilters((current) => ({ ...current, shirt_size: value }));
                    setSelectedIds(new Set());
                  },
                  options: Object.keys(counts?.facets.shirt_size ?? {})
                    .sort((a, b) => a.localeCompare(b, language))
                    .map((value) => ({
                      value,
                      label: value,
                      count: countFacet("shirt_size", value),
                    })),
                },
              ]
            : []),
          ...(askFoodIntolerances
            ? [
                {
                  id: "dietary",
                  label: t("dietaryRestrictions"),
                  icon: ChecksIcon,
                  type: "multiple" as const,
                  value: dietaryFilter,
                  onChange: (value: string[]) => {
                    setDietaryFilter(value);
                    setSelectedIds(new Set());
                  },
                  options: [
                    { value: "yes", label: t("withDietaryRestrictions") },
                    { value: "no", label: t("withoutDietaryRestrictions") },
                  ],
                },
                {
                  id: "dietary-kind",
                  label: t("foodIntolerances"),
                  icon: ChecksIcon,
                  type: "multiple" as const,
                  value: answerFilters.food_intolerances ?? [],
                  onChange: (value: string[]) => {
                    setAnswerFilters((current) => ({ ...current, food_intolerances: value }));
                    setSelectedIds(new Set());
                  },
                  options: intolerances.map((item) => ({
                    value: String(item.id),
                    label: pickText(item.label, language),
                  })),
                },
              ]
            : []),
          ...(template ?? [])
            .filter(
              (field) =>
                field.kind !== "file" &&
                field.kind !== "images" &&
                field.key !== "food_intolerances" &&
                field.key !== "shirt_size",
            )
            .map((field) => ({
              id: `answer:${field.key}`,
              label: pickText(field.label, language),
              icon: FileTextIcon,
              type: "multiple" as const,
              value: answerFilters[field.key] ?? [],
              onChange: (value: string[]) => {
                setAnswerFilters((current) => ({ ...current, [field.key]: value }));
                setSelectedIds(new Set());
              },
              options: Object.keys(counts?.facets[field.key] ?? {})
                .map((value) => ({
                  value,
                  count: countFacet(field.key, value),
                  label:
                    field.kind === "checkbox"
                      ? value === "true"
                        ? t("yesLabel")
                        : t("noLabel")
                      : (catalogueNames[`${field.kind}:${value}`] ??
                        (field.options?.find((option) => option.value === value)
                          ? pickText(
                              field.options.find((option) => option.value === value)!.label,
                              language,
                            )
                          : value)),
                }))
                .sort((a, b) => a.label.localeCompare(b.label, language)),
            })),
        ]}
        actions={
          (canExportFiles || canDecide) && (
            <ActionGroup className="justify-end">
              {canExportFiles && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      className="min-w-24 @max-2xl:w-(--control-height-default) @max-2xl:min-w-0 @max-2xl:px-0 @max-2xl:has-[>svg:first-child]:pl-0"
                      loading={panelExporting || exportingKey !== null}
                      ref={exportTriggerRef}
                    >
                      <ExportIcon aria-hidden="true" />
                      <span className="@max-2xl:sr-only">{t("export")}</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="max-w-[calc(100vw-2rem)] [&_[data-slot=dropdown-menu-item]]:whitespace-normal"
                  >
                    <DropdownMenuLabel>{t("exportMenuDataGroup")}</DropdownMenuLabel>
                    <DropdownMenuItem onSelect={() => void openExport()}>
                      <DownloadSimpleIcon aria-hidden="true" />
                      {t("exportMenuApplicationData")}
                    </DropdownMenuItem>
                    {fileFields.length > 0 && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel>{t("exportMenuFilesGroup")}</DropdownMenuLabel>
                      </>
                    )}
                    {fileFields.map((field, index) => (
                      <div key={field.key}>
                        {index > 0 && <DropdownMenuSeparator />}
                        <DropdownMenuItem
                          disabled={exportingKey === `${field.key}:all`}
                          onClick={() => void exportField(field, "all")}
                        >
                          {t("exportMenuDownloadAttachment", { field: fileLabel(field) })}
                        </DropdownMenuItem>
                        {field.shareable_with_sponsors && (
                          <DropdownMenuItem
                            disabled={exportingKey === `${field.key}:shared`}
                            onClick={() => void exportField(field, "shared")}
                          >
                            {t("exportMenuDownloadSharedAttachment", { field: fileLabel(field) })}
                          </DropdownMenuItem>
                        )}
                      </div>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </ActionGroup>
          )
        }
      />
      {responseMissing && !loadError && (
        <Alert>
          <AlertTitle>{t("responseLinkUnavailable")}</AlertTitle>
          <Button variant="outline" onClick={() => setSelectedId(null)}>
            {t("close")}
          </Button>
        </Alert>
      )}
      {stale && <StaleDataNotice onRetry={() => refetch()} />}

      {canDecide && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-surface bg-secondary px-3 py-1.5">
          <span className="text-xs font-medium tabular-nums">
            {t("selectedCount", { count: selectedIds.size })}
          </span>
          {total > selectedIds.size && (
            <Button variant="link" disabled={batchBusy} onClick={() => void selectAllMatching()}>
              {t("selectAllMatching", { count: total })}
            </Button>
          )}
          <ActionGroup className="ml-auto justify-end">
            {/* Primary action per workspace (decide / send / resend). Everything
                else lives under "More" to keep the bar uncluttered. */}
            {(workspace === "review" || workspace === "waitlist") && (
              <DropdownMenu open={decideOpen} onOpenChange={setDecideOpen} dir="ltr">
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" disabled={batchBusy}>
                    <ChecksIcon aria-hidden="true" />
                    {t("decide")}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" style={{ direction: "ltr" }}>
                  <DecisionChoiceItems
                    choices={
                      workspace === "review"
                        ? ["accepted", "rejected", "rejected_resubmit", "waitlist"]
                        : ["accepted", "rejected", "rejected_resubmit"]
                    }
                    waves={{ active: activeWave, all: waves }}
                    onClose={() => setDecideOpen(false)}
                    onChoose={(choice, destination) => {
                      const placed = destination === undefined ? {} : { wave: destination };
                      if (choice === "waitlist") {
                        void batchAction(
                          t("movedToWaitlistToast"),
                          "/api/responses/batch/waitlist",
                          placed,
                        );
                      } else {
                        void batchAction(t("decisionsApplied"), "/api/responses/batch/decide", {
                          decision: choice === "accepted" ? "accepted" : "rejected",
                          ...(choice === "rejected_resubmit" ? { return_to_draft: true } : {}),
                          ...placed,
                        });
                      }
                    }}
                  />
                  <DropdownMenuSeparator />
                  <ReturnToDraftItems
                    onClose={() => setDecideOpen(false)}
                    onChoose={(allowLate, autoAccept) =>
                      void batchAction(
                        t("returnedToDraft"),
                        "/api/responses/batch/return-to-draft",
                        {
                          allow_resubmit_after_close: allowLate,
                          auto_accept_on_resubmit: autoAccept,
                        },
                      )
                    }
                  />
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {workspace === "outbox" && (
              <Button
                variant="outline"
                disabled={batchBusy}
                onClick={() =>
                  batchAction(t("decisionsSent"), "/api/responses/batch/send-decision", { wave })
                }
                loading={batchBusy}
              >
                <PaperPlaneTiltIcon aria-hidden="true" />
                {t("send")}
              </Button>
            )}
            {workspace === "outbox" && waves.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" disabled={batchBusy || waveBusy}>
                    {t("moveToDecisionWave")}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {waves
                    .filter((number) => number !== wave)
                    .map((number) => (
                      <DropdownMenuItem
                        key={number}
                        onSelect={() =>
                          void batchAction(
                            t("decisionsMovedToWave", { wave: number }),
                            `/api/applications/${id}/decision-waves/move`,
                            { from_wave: wave, to_wave: number },
                          )
                        }
                      >
                        {t("decisionWave", { wave: number })}
                      </DropdownMenuItem>
                    ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {workspace === "sent" && (
              <Button
                variant="outline"
                disabled={batchBusy}
                onClick={() => setConfirmBatchResend(true)}
                loading={batchBusy}
              >
                <PaperPlaneTiltIcon aria-hidden="true" />
                {t("resend")}
              </Button>
            )}
            {(workspace === "outbox" || workspace === "sent") && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton
                    size={isMobile ? "icon" : "default"}
                    variant="outline"
                    disabled={batchBusy}
                    label={t("more")}
                  >
                    <DotsThreeIcon aria-hidden="true" />
                    {!isMobile && t("more")}
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>{t("revert")}</DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() =>
                      batchAction(
                        t("revertedToAcceptedInternal"),
                        "/api/responses/batch/revert-decision",
                        { decision: "accepted" },
                      )
                    }
                  >
                    {t("toAcceptedUnsend")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() =>
                      batchAction(
                        t("revertedToRejectedInternal"),
                        "/api/responses/batch/revert-decision",
                        { decision: "rejected" },
                      )
                    }
                  >
                    {t("toRejectedUnsend")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() =>
                      batchAction(t("movedBackToReview"), "/api/responses/batch/revert-decision", {
                        decision: "review",
                      })
                    }
                  >
                    {t("backToReview")}
                  </DropdownMenuItem>
                  {workspace === "sent" && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => setConfirmBatchReaccept(true)}>
                        {t("reacceptDeclinedExpired")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => setConfirmBatchRevoke(true)}
                      >
                        {t("revokeSpot")}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <IconButton
              size={isMobile ? "icon" : "default"}
              variant="ghost"
              label={t("clear")}
              disabled={batchBusy}
              onClick={() => setSelectedIds(new Set())}
            >
              <XIcon aria-hidden="true" />
              {!isMobile && t("clear")}
            </IconButton>
          </ActionGroup>
        </div>
      )}

      {exportFailures && (
        <Alert variant="destructive">
          <WarningCircleIcon aria-hidden="true" />
          <AlertTitle>{t("exportFailuresTitle", { field: exportFailures.fieldLabel })}</AlertTitle>
          <AlertDescription>
            <p>{t("exportFailuresDesc", { count: exportFailures.total })}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {exportFailures.items.map((item) => (
                <li key={item.responseId} className="flex flex-wrap items-center gap-2">
                  <span>{item.email}</span>
                  <Link
                    href={`/users/${item.userId}?tab=application`}
                    className="text-primary text-xs underline underline-offset-4"
                  >
                    {t("viewProfile")}
                  </Link>
                </li>
              ))}
            </ul>
            {exportFailures.total > exportFailures.items.length && (
              <p className="text-muted-foreground mt-2 text-xs">
                {t("exportFailuresMoreNotShown", {
                  count: exportFailures.total - exportFailures.items.length,
                })}
              </p>
            )}
            <Button className="mt-3" variant="outline" onClick={() => setExportFailures(null)}>
              {t("dismissResult")}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <AlertModal
        open={confirmBatchResend}
        onOpenChange={setConfirmBatchResend}
        title={t("resendDecisionsConfirmTitle", { count: selectedIds.size })}
        description={t("resendDecisionsWarning")}
        cancelLabel={t("cancel")}
        confirmLabel={t("resend")}
        pending={batchBusy}
        onConfirm={() => {
          void batchAction(t("decisionsResent"), "/api/responses/batch/resend-decision").finally(
            () => setConfirmBatchResend(false),
          );
        }}
      />

      <AlertModal
        open={confirmBatchReaccept}
        onOpenChange={setConfirmBatchReaccept}
        title={t("reacceptConfirmTitle", { count: selectedIds.size })}
        description={t("reacceptWarning")}
        cancelLabel={t("cancel")}
        confirmLabel={t("reaccept")}
        pending={batchBusy}
        onConfirm={() => {
          void batchAction(t("reaccepted"), "/api/responses/batch/re-accept").finally(() =>
            setConfirmBatchReaccept(false),
          );
        }}
      />

      <AlertModal
        open={confirmBatchRevoke}
        onOpenChange={setConfirmBatchRevoke}
        title={t("revokeSpot")}
        description={t("revokeSpotWarning")}
        cancelLabel={t("cancel")}
        confirmLabel={t("revokeSpot")}
        destructive
        pending={batchBusy}
        onConfirm={() => {
          void batchAction(t("spotsRevoked"), "/api/responses/batch/revoke-spot").finally(() =>
            setConfirmBatchRevoke(false),
          );
        }}
      />

      {canExportFiles && (
        <ApplicationExportPanel
          applicationId={id}
          responseIds={exportIds}
          open={exportOpen}
          onOpenChange={setExportOpen}
          onExportingChange={setPanelExporting}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            exportTriggerRef.current?.focus();
          }}
          trigger={false}
        />
      )}
      <DataTable
        renderMobileRow={(row) => (
          <div className="flex min-w-0 items-start gap-3 px-2 py-3">
            {canDecide && (
              <Checkbox
                className="mt-1"
                aria-label={`${t("selectRow")}: ${row.name ?? row.email}`}
                checked={selectedIds.has(String(row.id))}
                onCheckedChange={(checked) =>
                  setSelectedIds((current) => {
                    const next = new Set(current);
                    if (checked) next.add(String(row.id));
                    else next.delete(String(row.id));
                    return next;
                  })
                }
              />
            )}
            <div className="min-w-0 flex-1 space-y-(--space-related)">
              <PlainButton
                type="button"
                onClick={() => setSelectedId(row.id)}
                className="button-interaction block w-full min-w-0 rounded-control text-left"
              >
                <span className="block font-semibold wrap-anywhere">{row.name ?? row.email}</span>
                {row.name && (
                  <span className="block text-xs text-muted-foreground wrap-anywhere">
                    {row.email}
                  </span>
                )}
              </PlainButton>
              <ResponseStatus response={row} t={t} />
              <dl className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
                {columns
                  .filter((column) => {
                    if (column.id === "applicant" || column.id === "status") return false;
                    if (column.id === "score") return row.avg_score != null || row.review_count > 0;
                    if (column.id === "submitted") return Boolean(row.submitted_at);
                    if (column.id === "communicated") return Boolean(row.decision_sent_at);
                    if (column.id === "deadline") return Boolean(row.confirmation_expires_at);
                    return true;
                  })
                  .map((column) => (
                    <div
                      key={column.id}
                      className="flex max-w-full items-baseline gap-1 wrap-anywhere"
                    >
                      <dt className="text-muted-foreground">{column.header}</dt>
                      <dd className="min-w-0">{column.cell(row)}</dd>
                    </div>
                  ))}
              </dl>
            </div>
          </div>
        )}
        columns={columns}
        data={held.items}
        getRowId={(r) => String(r.id)}
        loading={loading && !hasLoaded}
        error={loadError ? { message: loadError, onRetry: () => refetch() } : undefined}
        onRowClick={(r) => setSelectedId(r.id)}
        selectable={canDecide}
        selectedIds={selectedIds}
        onSelectionChange={(next) =>
          setSelectedIds((current) =>
            mergePageSelection(
              current,
              rows.map((row) => String(row.id)),
              next,
            ),
          )
        }
        sort={sort}
        onSortChange={setSort}
        selectionMenu={
          <ScoreSelection
            findMatches={findScoreMatches}
            onSelect={setSelectedIds}
            disabled={loading || batchBusy || Boolean(loadError)}
          />
        }
        empty={{
          title: t("noResponsesTitle"),
          art: "document",
          description: filtersActive ? t("noResponsesMatchFilterDesc") : t("noResponsesInViewDesc"),
        }}
        filteredEmpty={{
          active: filtersActive,
          onClear: () => {
            setStatusFilter([]);
            setMyReviewFilter([]);
            setAnswerFilters({});
            setDietaryFilter([]);
            setSearch("");
            setSelectedIds(new Set());
            document.getElementById("response-search")?.focus();
          },
        }}
      />

      {total > 0 && (
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-muted-foreground text-xs">
            {t("rangeOfTotal", {
              start: pageOffset + 1,
              end: Math.min(pageOffset + RESPONSES_PAGE_SIZE, total),
              total,
            })}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={pageOffset === 0}
              onClick={() => setOffset(Math.max(0, pageOffset - RESPONSES_PAGE_SIZE))}
            >
              {t("previous")}
            </Button>
            <Button
              variant="outline"
              disabled={pageOffset + RESPONSES_PAGE_SIZE >= total}
              onClick={() => setOffset(pageOffset + RESPONSES_PAGE_SIZE)}
            >
              {t("next")}
            </Button>
          </div>
        </div>
      )}
      {reviewed && (
        <ReviewModal
          key={reviewKey}
          open={reviewOpen}
          response={reviewed}
          applicationId={id}
          decisionWaves={{ active: activeWave, all: waves }}
          template={template}
          sections={sections}
          askShirtSize={askShirtSize}
          reviewHiddenFields={reviewHiddenFields}
          onStandardViewSaved={onStandardViewSaved}
          askFoodIntolerances={askFoodIntolerances}
          onClose={() => {
            setSelectedId(null);
            setDecisionStatusOverrides({});
            refetch();
          }}
          onChanged={() => refetch()}
          workspace={workspace}
          onDecisionStatusChange={(status) => {
            setDecisionStatusOverrides((current) => ({
              ...current,
              [reviewed.id]: status,
            }));
          }}
          onNavigate={(dir) => {
            if (selectedIndex < 0) return;
            const next = navigationIds?.[selectedIndex + (dir === "next" ? 1 : -1)];
            if (next !== undefined) setSelectedId(next);
          }}
          canGoPrev={selectedIndex > 0}
          canGoNext={selectedIndex >= 0 && selectedIndex < (navigationIds?.length ?? 0) - 1}
        />
      )}
    </div>
  );
}
