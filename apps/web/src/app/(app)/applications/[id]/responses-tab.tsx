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
import { useEffect, useMemo, useRef, useState } from "react";
import { ApplicationExportPanel } from "@/components/applications/application-export-panel";
import {
  DecisionChoiceItems,
  ReturnToDraftItems,
} from "@/components/applications/decision-choices";
import { ReviewModal } from "@/components/applications/review-modal";
import { ActionGroup } from "@/components/common/action-group";
import { AlertModal } from "@/components/common/alert-modal";
import { DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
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
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { api, apiDownload, isNotFoundError, parseExportFailures } from "@/lib/api";
import { apiErrorText, errorText } from "@/lib/api-error-text";
import {
  type ApplicationWorkspace,
  applicationStatusLabel,
  rowsForWorkspace,
  statusesForWorkspace,
} from "@/lib/application-workflow";
import type { FormSection, ResponseRow, TemplateField } from "@/lib/applications";
import { pickText, useLocale } from "@/lib/i18n";
import { useCan, useMe } from "@/lib/session";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { type BatchResponse, groupSkips, runChunkedBatch, skipReasonText } from "./chunked-batch";
import { buildResponseColumns, ResponseStatus } from "./response-columns";
import {
  answerValues,
  hasDietaryRestrictions,
  matchesResponseSearch,
  type SharedResponseFilters,
} from "./response-filters";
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

const RESPONSES_PAGE_SIZE = 200;

// The review table filters, sorts and counts on the client, so it needs every
// row; pages keep each request and its JSON payload bounded. Rows are keyed by
// id because a live change between pages can shift offsets.
async function loadAllResponses(applicationId: number, signal?: AbortSignal) {
  const rows = new Map<number, ResponseRow>();
  let activeDecisionWave = 1;
  let total = 0;
  let offset = 0;
  do {
    const page = await api.get<{
      responses: ResponseRow[];
      active_decision_wave: number;
      total?: number;
    }>(
      `/api/applications/${applicationId}/responses?limit=${RESPONSES_PAGE_SIZE}&offset=${offset}`,
      { signal },
    );
    for (const row of page.responses) rows.set(row.id, row);
    activeDecisionWave = page.active_decision_wave;
    total = page.total ?? 0;
    offset += RESPONSES_PAGE_SIZE;
    if (page.responses.length === 0) break;
  } while (offset < total);
  return { responses: [...rows.values()], active_decision_wave: activeDecisionWave };
}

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
  scope,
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
  /** The workspace tabs; they share the toolbar row with search and filters. */
  scope?: React.ReactNode;
  /** Outbox: the wave the header's send button would send, null when nothing is pending. */
  /** Bumped by the page after sending a wave so the list reloads. */
  reloadToken?: number;
  onSendTarget?: (target: { wave: number; canSend: boolean; waves: number[] } | null) => void;
}) {
  const { t, language } = useLocale();
  const me = useMe();
  const isMobile = useIsMobile();
  const canDecide = useCan(CAPABILITIES.APPLICATIONS_DECIDE);
  const canExportFiles = useCan(CAPABILITIES.EXPORTS_RUN);
  const fileFields = useMemo(() => (template ?? []).filter((f) => f.kind === "file"), [template]);
  // Soft, in-place refresh when a response changes (submitted, reviewed,
  // decided) elsewhere. A failed background refetch keeps the table and the
  // reviewer's selection (#1012).
  const {
    data: responsesData,
    error,
    loading,
    stale,
    refetch,
  } = useLiveQuery(
    (signal) => loadAllResponses(id, signal),
    domainScope(SSE_TOPICS.APPLICATIONS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["applications", id, "responses"] },
  );
  const allRows = useMemo(() => responsesData?.responses ?? [], [responsesData]);
  const hasLoaded = responsesData !== null;
  const loadError =
    error && (responsesData === null || isNotFoundError(error))
      ? apiErrorText(error, t, t("couldNotLoadResponses"))
      : null;
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const { selectedId, setSelectedId } = useResponseSelection();
  const { search, setSearch, answerFilters, setAnswerFilters, dietaryFilter, setDietaryFilter } =
    shared;
  const [myReviewFilter, setMyReviewFilter] = useState<string[]>([]);
  const { intolerances } = useFoodIntolerances();
  const catalogueNames = useCatalogueNames(allRows, template);
  const [decisionStatusOverrides, setDecisionStatusOverrides] = useState<Record<number, string>>(
    {},
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedWave, setSelectedWave] = useState<number | null>(null);
  const [waveBusy, setWaveBusy] = useState(false);
  const [decideOpen, setDecideOpen] = useState(false);
  const [waveMenuOpen, setWaveMenuOpen] = useState(false);
  const activeWave = responsesData?.active_decision_wave ?? 1;
  const waves = useMemo(
    () =>
      [
        ...new Set([
          activeWave,
          ...rowsForWorkspace(allRows, "outbox").map((row) => row.decision_wave ?? 1),
        ]),
      ].sort((a, b) => a - b),
    [activeWave, allRows],
  );
  const wave = selectedWave !== null && waves.includes(selectedWave) ? selectedWave : activeWave;
  // A new snapshot clears optimistic decisions and keeps the reviewer's
  // selection, dropping rows that no longer exist (#1012).
  const [syncedResponses, setSyncedResponses] = useState(responsesData);
  if (responsesData !== syncedResponses) {
    setSyncedResponses(responsesData);
    setDecisionStatusOverrides({});
    const remaining = new Set(
      allRows
        .filter((row) => workspace !== "outbox" || (row.decision_wave ?? 1) === wave)
        .map((row) => String(row.id)),
    );
    setSelectedIds((current) => {
      const next = new Set([...current].filter((rowId) => remaining.has(rowId)));
      return next.size === current.size ? current : next;
    });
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
  // The table's own search/sort-applied row order, for modal prev/next.
  const [visibleRows, setVisibleRows] = useState<ResponseRow[]>([]);

  const scopeRows = useMemo(() => rowsForWorkspace(allRows, workspace), [allRows, workspace]);
  const lastReload = useRef(reloadToken);
  useEffect(() => {
    if (lastReload.current === reloadToken) return;
    lastReload.current = reloadToken;
    void refetch();
  }, [reloadToken, refetch]);
  const hasPending = (number: number) =>
    scopeRows.some((row) => (row.decision_wave ?? 1) === number);
  const canSendWave = scopeRows.some((row) => (row.decision_wave ?? 1) === wave);
  useEffect(() => {
    if (workspace !== "outbox" || !onSendTarget) return;
    onSendTarget(responsesData ? { wave, canSend: canSendWave, waves } : null);
    return () => onSendTarget(null);
  }, [workspace, onSendTarget, responsesData, wave, canSendWave, waves]);
  const countBy = (values: (row: ResponseRow) => string[], value: string) =>
    scopeRows.filter((row) => values(row).includes(value)).length;

  const rows = useMemo(() => {
    return scopeRows.filter(
      (row) =>
        (workspace !== "outbox" || (row.decision_wave ?? 1) === wave) &&
        (statusFilter.length === 0 || statusFilter.includes(row.status)) &&
        matchesResponseSearch(row, search) &&
        (myReviewFilter.length === 0 ||
          myReviewFilter.includes(
            row.reviews.some((review) => review.author_id === me?.id && review.score != null)
              ? "reviewed"
              : "pending",
          )) &&
        (dietaryFilter.length === 0 ||
          dietaryFilter.includes(hasDietaryRestrictions(row) ? "yes" : "no")) &&
        Object.entries(answerFilters).every(
          ([key, values]) =>
            values.length === 0 ||
            answerValues(
              key === "food_intolerances"
                ? row.food_intolerances
                : key === "shirt_size"
                  ? row.shirt_size
                  : row.responses[key],
            ).some((value) => values.includes(value)),
        ),
    );
  }, [
    scopeRows,
    workspace,
    wave,
    statusFilter,
    search,
    dietaryFilter,
    answerFilters,
    myReviewFilter,
    me?.id,
  ]);

  // Keep the table snapshot stable while a response modal is open: accepting a
  // review moves it out of this workspace, and the reviewer should still be
  // able to navigate the familiar set and use undo.
  const reloadUnlessModalOpen = () => {
    if (selectedId === null) refetch();
  };

  const selected = useMemo(() => {
    const row = allRows.find((r) => r.id === selectedId);
    if (!row) return null;
    const status = decisionStatusOverrides[row.id];
    return status && status !== row.status ? { ...row, status } : row;
  }, [decisionStatusOverrides, allRows, selectedId]);
  // Prev/next walk the list as it was when the response opened, in that order.
  // A score, a decision or a status change must not drop the person from it or
  // reorder it under the reviewer; it is released only when the modal closes.
  const [navigationIds, setNavigationIds] = useState<number[] | null>(null);
  useEffect(() => {
    if (selectedId === null) setNavigationIds(null);
    else if (visibleRows.length > 0) {
      setNavigationIds((current) => current ?? visibleRows.map((row) => row.id));
    }
  }, [selectedId, visibleRows]);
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
    // Send in the table's visible order so that, when capacity runs out, the
    // rows staff ranked first are the ones processed first (H14).
    const position = new Map(visibleRows.map((row, index) => [row.id, index]));
    const ids = selectedArr
      .map((row) => row.id)
      .sort((a, b) => (position.get(a) ?? Infinity) - (position.get(b) ?? Infinity));
    const result = await runChunkedBatch(ids, (response_ids) =>
      api.post<BatchResponse>(
        path,
        { ...extra, response_ids },
        {
          headers: { "Idempotency-Key": crypto.randomUUID() },
        },
      ),
    );
    const applicantName = (id: number) => {
      const row = allRows.find((candidate) => candidate.id === id);
      return row?.name ?? row?.email ?? `#${id}`;
    };
    const skipped = result.skipped.map((item) => ({
      id: item.id,
      reason: skipReasonText(item.code, t),
      applicant: applicantName(item.id),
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

  const selectedArr = useMemo(
    () => rows.filter((r) => selectedIds.has(String(r.id))),
    [rows, selectedIds],
  );

  // The export offers what the person is looking at: the selection, else a filtered list.
  const exportResponseIds =
    selectedArr.length > 0
      ? selectedArr.map((r) => Number(r.id))
      : rows.length > 0 && rows.length < scopeRows.length
        ? rows.map((r) => Number(r.id))
        : undefined;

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
        scope={scope}
        scopeSelector={
          workspace === "outbox" && responsesData ? (
            <DropdownMenu open={waveMenuOpen} onOpenChange={setWaveMenuOpen}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={t("decisionWaves")}
                  disabled={waveBusy}
                  className="inline-flex h-(--control-height-default) items-center gap-1.5 rounded-lg bg-secondary p-1 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                >
                  <span className="inline-flex h-full items-center gap-1.5 rounded-md bg-background px-2 text-foreground shadow-sm">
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
                </button>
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
                          <button
                            type="button"
                            tabIndex={-1}
                            aria-label={t("deleteDecisionWave", { wave: number })}
                            title={t("deleteDecisionWave", { wave: number })}
                            disabled={batchBusy || waveBusy}
                            className="ml-auto rounded-sm p-0.5 text-muted-foreground hover:text-destructive"
                            onPointerDown={(event) => event.stopPropagation()}
                            onPointerUp={(event) => event.stopPropagation()}
                            onClick={(event) => {
                              event.stopPropagation();
                              setWaveMenuOpen(false);
                              void changeActiveWave(number, true);
                            }}
                          >
                            <TrashIcon aria-hidden="true" />
                          </button>
                        )}
                      {canDecide ? (
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={t("activateDecisionWave", { wave: number })}
                          aria-pressed={number === activeWave}
                          title={t("activateDecisionWave", { wave: number })}
                          disabled={batchBusy || waveBusy}
                          className={cn(
                            "rounded-sm p-0.5 text-muted-foreground hover:text-foreground aria-pressed:text-primary",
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
                        </button>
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
              {t("tableResultCount", { count: rows.length })}
            </span>
            {(workspace === "review" || workspace === "waitlist") && canDecide && responsesData && (
              <span className="text-muted-foreground text-xs">
                {t("reviewActiveDecisionWave", { wave: activeWave })}
              </span>
            )}
          </div>
        }
        stackActionsWhenNarrow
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
              count: countBy((row) => [row.status], status),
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
                  options: [...new Set(allRows.flatMap((row) => answerValues(row.shirt_size)))]
                    .sort((a, b) => a.localeCompare(b, language))
                    .map((value) => ({
                      value,
                      label: value,
                      count: countBy((row) => answerValues(row.shirt_size), value),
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
              options: [
                ...new Set(allRows.flatMap((row) => answerValues(row.responses[field.key]))),
              ]
                .map((value) => ({
                  value,
                  count: countBy((row) => answerValues(row.responses[field.key]), value),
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
                      aria-label={t("export")}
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
                    <DropdownMenuItem onSelect={() => setExportOpen(true)}>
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
      {selectedId !== null && hasLoaded && !selected && !loadError && (
        <Alert>
          <AlertTitle>{t("responseLinkUnavailable")}</AlertTitle>
          <Button variant="outline" size="sm" onClick={() => setSelectedId(null)}>
            {t("close")}
          </Button>
        </Alert>
      )}
      {stale && <StaleDataNotice onRetry={() => refetch()} />}

      {canDecide && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-secondary px-3 py-1.5">
          <span className="text-xs font-medium tabular-nums">
            {t("selectedCount", { count: selectedIds.size })}
          </span>
          <ActionGroup className="ml-auto justify-end">
            {/* Primary action per workspace (decide / send / resend). Everything
                else lives under "More" to keep the bar uncluttered. */}
            {(workspace === "review" || workspace === "waitlist") && (
              <DropdownMenu open={decideOpen} onOpenChange={setDecideOpen} dir="ltr">
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" disabled={batchBusy}>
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
                size="sm"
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
                  <Button size="sm" variant="outline" disabled={batchBusy || waveBusy}>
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
                size="sm"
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
                  <Button
                    size={isMobile ? "icon-sm" : "sm"}
                    variant="outline"
                    disabled={batchBusy}
                    aria-label={t("more")}
                  >
                    <DotsThreeIcon aria-hidden="true" />
                    {!isMobile && t("more")}
                  </Button>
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
            <Button
              size={isMobile ? "icon-sm" : "sm"}
              variant="ghost"
              aria-label={t("clear")}
              disabled={batchBusy}
              onClick={() => setSelectedIds(new Set())}
            >
              <XIcon aria-hidden="true" />
              {!isMobile && t("clear")}
            </Button>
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
            <Button
              className="mt-3"
              size="sm"
              variant="outline"
              onClick={() => setExportFailures(null)}
            >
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
          responseIds={exportResponseIds}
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
          <div className="flex min-w-0 items-start gap-2.5 px-2 py-3">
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
            <div className="min-w-0 flex-1 space-y-1.5">
              <button
                type="button"
                onClick={() => setSelectedId(row.id)}
                className="button-interaction block w-full min-w-0 rounded-sm text-left"
              >
                <span className="block font-semibold wrap-anywhere">{row.name ?? row.email}</span>
                {row.name && (
                  <span className="block text-xs text-muted-foreground wrap-anywhere">
                    {row.email}
                  </span>
                )}
              </button>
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
        data={rows}
        getRowId={(r) => String(r.id)}
        loading={loading}
        error={loadError ? { message: loadError, onRetry: () => refetch() } : undefined}
        onRowClick={(r) => setSelectedId(r.id)}
        getRowLabel={(r) => r.name ?? r.email}
        selectable={canDecide}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        onVisibleRowsChange={setVisibleRows}
        selectionMenu={
          <ScoreSelection
            rows={rows}
            onSelect={setSelectedIds}
            disabled={loading || batchBusy || Boolean(loadError)}
          />
        }
        pageSize={15}
        empty={{
          title: t("noResponsesTitle"),
          description:
            statusFilter.length === 0 &&
            myReviewFilter.length === 0 &&
            !search.trim() &&
            dietaryFilter.length === 0 &&
            !Object.values(answerFilters).some((values) => values.length > 0)
              ? t("submissionsAppearHereDesc")
              : t("noResponsesMatchFilterDesc"),
        }}
        filteredEmpty={{
          active:
            statusFilter.length > 0 ||
            myReviewFilter.length > 0 ||
            search.trim().length > 0 ||
            dietaryFilter.length > 0 ||
            Object.values(answerFilters).some((values) => values.length > 0),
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

      {selected && (
        <ReviewModal
          response={selected}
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
              [selected.id]: status,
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
