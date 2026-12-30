"use client";

// Shared with users/[id], and a route's page.tsx must not be imported by another route.

import { LOGISTICS_SECTION_KEY } from "@hackos/shared/applications";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { FileTextIcon } from "@phosphor-icons/react/dist/csr/FileText";
import { LinkIcon } from "@phosphor-icons/react/dist/csr/Link";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useEffect, useRef, useState } from "react";
import { exportAnswers } from "@/components/applications/answers-export";
import {
  AnswersSection,
  PreviousRejections,
  RejectionReasonCard,
  ReviewsPage,
  StaffNotesCard,
} from "@/components/applications/answers-section";
import { applicationFiles } from "@/components/applications/application-files";
import type { DecisionWaves } from "@/components/applications/decision-choices";
import { DecisionMenu, type RunOptions } from "@/components/applications/decision-menu";
import {
  FloatingReviewPanel,
  InlineReviewPanel,
  type ReviewComposerProps,
  ReviewPanelCard,
} from "@/components/applications/review-composer";
import {
  FileViewerDocking,
  type FileViewerSide,
} from "@/components/applications/review-file-docking";
import {
  ApplicationFileViewer,
  ApplicationFileViewerPanel,
} from "@/components/applications/review-file-viewer";
import { type ReviewSyncMessage, useReviewSync } from "@/components/applications/review-sync";
import { ReviewViewMenu, useReviewView } from "@/components/applications/review-view-menu";
import { useReviewAutosave } from "@/components/applications/use-review-autosave";
import { AuditHistory } from "@/components/audit/audit-history";
import { InlineConfirm } from "@/components/common/inline-confirm";
import { Modal } from "@/components/common/modal";
import { MoreMenu } from "@/components/common/more-menu";
import { StatusBadge } from "@/components/common/status-badge";
import { type FieldValue, templateFieldId } from "@/components/common/template-field-control";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { HoverHint } from "@/components/ui/tooltip";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { groupApplicationFields } from "@/lib/application-field-groups";
import { logisticsPreviewFields, withLogisticsSection } from "@/lib/application-form";
import {
  fieldErrorsFromApi,
  isLeftBlank,
  validateFieldOnBlur,
  validationErrorSummary,
} from "@/lib/application-validation";
import {
  type ApplicationWorkspace,
  applicationStatusLabel,
  applicationStatusNeedsAction,
  applicationStatusTone,
} from "@/lib/application-workflow";
import {
  type FormSection,
  fmtScore,
  type ResponseRow,
  type TemplateField,
} from "@/lib/applications";
import { openCompanionWindow, useCompanionWindowPreference } from "@/lib/companion-window";
import { type Translate, useLocale } from "@/lib/i18n";
import { readLocal, writeLocal } from "@/lib/local-storage";
import { useCan, useMe } from "@/lib/session";
import { showErrorToast, toast } from "@/lib/toast";
import type { Intolerance, Language } from "@/lib/types";
import { cn } from "@/lib/utils";

const FILE_VIEWER_SIDE_STORAGE_KEY = "hackos.application-review.file-viewer-side";

/** Read-only: shirt size and dietary data live on the user row and are edited from the profile. */
function reviewLogisticsFields(
  askShirtSize: boolean,
  askFoodIntolerances: boolean,
  intolerances: Intolerance[],
): TemplateField[] {
  return logisticsPreviewFields(askShirtSize, askFoodIntolerances, intolerances, []).map((field) =>
    field.key === "shirt_size"
      ? { ...field, kind: "text", required: false, options: undefined }
      : field,
  );
}

function ReviewStatus({
  st,
  returnOnSend,
  t,
}: {
  st: string;
  returnOnSend: boolean;
  t: Translate;
}) {
  const label = <span className="truncate">{applicationStatusLabel(st, t, returnOnSend)}</span>;
  if (!applicationStatusNeedsAction(st, "staff"))
    return <span className="flex min-w-0 text-foreground text-sm">{label}</span>;
  return <StatusBadge tone={applicationStatusTone(st)}>{label}</StatusBadge>;
}

function ReviewStatusRow({
  response,
  st,
  returnOnSend,
  reviewedByMe,
  t,
  canRevealReviews,
  onShowReviews,
  className,
}: {
  response: ResponseRow;
  st: string;
  returnOnSend: boolean;
  reviewedByMe: boolean;
  t: Translate;
  canRevealReviews: boolean;
  onShowReviews: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn("flex flex-wrap items-center gap-x-2 gap-y-2 text-xs sm:gap-x-3", className)}
    >
      <div className="hidden sm:flex">
        <ReviewStatus st={st} returnOnSend={returnOnSend} t={t} />
      </div>
      {fmtScore(response.avg_score) && (
        <span className="text-muted-foreground shrink-0 tabular-nums">
          {t("reviewAverageScore", { score: fmtScore(response.avg_score) })}
        </span>
      )}
      {reviewedByMe && (
        <HoverHint text={t("reviewedByYou")}>
          <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
            <CheckIcon aria-hidden="true" className="size-3.5" />
            <span className="sr-only sm:not-sr-only">{t("reviewedByYou")}</span>
          </span>
        </HoverHint>
      )}
      {canRevealReviews && response.review_count > 0 && (
        <Button
          type="button"
          size="xs"
          variant="ghost"
          flush="end"
          className="ms-auto"
          onClick={onShowReviews}
        >
          {t("viewReviews", { count: response.review_count })}
        </Button>
      )}
    </div>
  );
}

export function ReviewModal({
  open,
  response,
  applicationId,
  template,
  sections = [],
  askShirtSize = false,
  askFoodIntolerances = false,
  reviewHiddenFields = [],
  onStandardViewSaved,
  onClose,
  onChanged,
  onNavigate,
  onDecisionStatusChange,
  canGoPrev = false,
  canGoNext = false,
  decisionWaves,
}: {
  open: boolean;
  response: ResponseRow;
  applicationId: number;
  decisionWaves?: DecisionWaves;
  template: TemplateField[] | null;
  /** H11 */
  sections?: FormSection[];
  /** H12 */
  askShirtSize?: boolean;
  askFoodIntolerances?: boolean;
  /** H13 */
  reviewHiddenFields?: string[];
  onStandardViewSaved?: () => void;
  onClose: () => void;
  onChanged: () => unknown;
  workspace?: ApplicationWorkspace;
  onDecisionStatusChange?: (status: ResponseRow["status"]) => void;
  /** Omit where there is no list to page through. */
  onNavigate?: (direction: "prev" | "next") => void;
  canGoPrev?: boolean;
  canGoNext?: boolean;
}) {
  const { t } = useLocale();
  const canReview = useCan(CAPABILITIES.APPLICATIONS_REVIEW);
  const canManage = useCan(CAPABILITIES.APPLICATIONS_MANAGE);
  const canDecide = useCan(CAPABILITIES.APPLICATIONS_DECIDE);
  const canOverride = useCan(CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE);
  const canEdit = useCan(CAPABILITIES.APPLICATIONS_EDIT_RESPONSE);
  const canExport = useCan(CAPABILITIES.EXPORTS_RUN);
  const me = useMe();
  const lang = (me?.language ?? "es") as Language;
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  // The reviewer can move to the next applicant while a save is on its way (H13).
  const shownIdRef = useRef(response.id);
  shownIdRef.current = response.id;
  const stillShown = () => shownIdRef.current === response.id;

  const [staffNotes, setStaffNotes] = useState(response.staff_notes ?? "");
  const [savingNotes, setSavingNotes] = useState(false);
  const { intolerances } = useFoodIntolerances();

  const hasLogisticsFields = askShirtSize || askFoodIntolerances;
  const answerFields = [
    ...(template ?? []),
    ...reviewLogisticsFields(askShirtSize, askFoodIntolerances, intolerances),
  ];
  const answerSections = withLogisticsSection(sections, hasLogisticsFields);
  const answerValues: Record<string, unknown> = {
    ...response.responses,
    shirt_size: response.shirt_size,
    food_intolerances: response.food_intolerances?.map(String) ?? [],
    food_intolerance_notes: response.food_intolerance_notes,
  };
  const files = applicationFiles(answerFields, answerValues, lang);

  const myReview = response.reviews.find((review) => review.author_id === me?.id);
  const reviewDraft = useReviewAutosave(
    response.id,
    canReview,
    { score: myReview?.score ?? null, notes: myReview?.notes ?? "" },
    () => void onChangedRef.current(),
  );
  const [busy, setBusy] = useState(false);
  // The PUT replaces the whole responses object, so every existing key is seeded.
  const [editing, setEditing] = useState(false);
  const [viewAll, setViewAll] = useState(false);
  const standardKey = reviewHiddenFields.join("\n");
  const [standardHidden, setStandardHidden] = useState(reviewHiddenFields);
  // biome-ignore lint/correctness/useExhaustiveDependencies: standardKey is the stable identity of reviewHiddenFields
  useEffect(() => setStandardHidden(reviewHiddenFields), [standardKey]);
  const reviewView = useReviewView(applicationId, standardHidden);
  const [savingStandardView, setSavingStandardView] = useState(false);
  // Editing always exposes every answer.
  const compactView = !viewAll && !editing;
  const shownFields = compactView
    ? answerFields.filter((field) => !reviewView.hidden.has(field.key))
    : answerFields;
  const [editValues, setEditValues] = useState<Record<string, unknown>>(response.responses);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirming, setConfirming] = useState<"revoke" | "reaccept" | "decline" | null>(null);
  const [rejectionReason, setRejectionReason] = useState(response.rejection_reason ?? null);
  const [savingReason, setSavingReason] = useState(false);
  const [activeFileIndex, setActiveFileIndex] = useState(0);
  const [reviewPage, setReviewPage] = useState<"application" | "reviews">("application");
  const [modalStatus, setModalStatus] = useState(response.status);
  const [returnOnSend, setReturnOnSend] = useState(response.return_on_send ?? false);
  const [fileViewerPreviewSide, setFileViewerPreviewSide] = useState<FileViewerSide | null>(null);
  const [fileViewerDragging, setFileViewerDragging] = useState(false);
  const [fileViewerSide, setFileViewerSide] = useState<FileViewerSide>("left");
  const [desktopFloating, setDesktopFloating] = useState(false);
  // Only for a popup opened from an answer's external link; a manual open keeps the inline
  // composer.
  const [inlineReviewHidden, setInlineReviewHidden] = useState(false);
  const reviewWindowRef = useRef<Window | null>(null);
  const { windowOnLinks, changeWindowOnLinks } = useCompanionWindowPreference();
  const mountedRef = useRef(true);

  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const closeReviewWindowRef = useRef<() => void>(undefined);
  closeReviewWindowRef.current = function closeReviewWindow() {
    const existingWindow = reviewWindowRef.current;
    reviewWindowRef.current = null;
    if (existingWindow && !existingWindow.closed) existingWindow.close();
  };

  // Returning to this tab, or closing the modal, leaves the popup with nothing to do.
  useEffect(() => {
    function handleFocus() {
      if (document.visibilityState === "visible") closeReviewWindowRef.current?.();
    }
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleFocus);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleFocus);
    };
  }, []);

  useEffect(() => {
    if (!open) closeReviewWindowRef.current?.();
    return () => closeReviewWindowRef.current?.();
  }, [open]);

  useEffect(() => {
    const savedSide = readLocal(FILE_VIEWER_SIDE_STORAGE_KEY);
    if (savedSide === "left" || savedSide === "right") {
      // Read after mount to avoid a hydration mismatch.
      setFileViewerSide(savedSide);
    }
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const update = () => setDesktopFloating(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const navigate = onNavigate;
    if (!open || !navigate) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
      ) {
        return;
      }
      if (
        event.target instanceof Element &&
        event.target.closest(
          "input, textarea, select, [contenteditable='true'], [role='combobox'], [role='menu'][data-state='open']",
        )
      ) {
        return;
      }

      const direction = event.key === "ArrowLeft" ? "prev" : "next";
      const canNavigate = direction === "prev" ? canGoPrev : canGoNext;
      if (!canNavigate) return;

      event.preventDefault();
      navigate?.(direction);
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [open, canGoNext, canGoPrev, onNavigate]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only re-seed on navigating to a different response/user, not on every response.reviews identity change (e.g. after this same reviewer's own autosave).
  useEffect(() => {
    const mine = response.reviews.find((review) => review.author_id === me?.id);
    reviewDraft.seed(response.id, { score: mine?.score ?? null, notes: mine?.notes ?? "" });
    setModalStatus(response.status);
    setReturnOnSend(response.return_on_send ?? false);
    setStaffNotes(response.staff_notes ?? "");
    setRejectionReason(response.rejection_reason ?? null);
    setEditValues({ ...response.responses });
    setEditErrors({});
    setEditing(false);
    setConfirming(null);
    setActiveFileIndex(0);
    setReviewPage("application");
  }, [response.id, me?.id, canReview]);

  function updateModalStatus(status: ResponseRow["status"]) {
    if (stillShown()) setModalStatus(status);
    onDecisionStatusChange?.(status);
  }

  function changeFileViewerSide(side: FileViewerSide) {
    setFileViewerSide(side);
    writeLocal(FILE_VIEWER_SIDE_STORAGE_KEY, side);
  }

  // The popup autosaves on its own; this tab only mirrors it, so the two never PUT the same row.
  useReviewSync(
    open ? applicationId : null,
    reviewDraft.responseId === response.id
      ? {
          responseId: response.id,
          score: reviewDraft.score,
          notes: reviewDraft.notes,
          saveState: reviewDraft.saveState,
          status: modalStatus,
        }
      : null,
    (message: ReviewSyncMessage) => {
      if (message.responseId !== response.id) return;
      if (reviewDraft.applyRemote(message) && message.saveState === "saved") {
        void onChangedRef.current();
      }
    },
  );

  async function saveStandardView(hidden: string[]) {
    setSavingStandardView(true);
    try {
      await api.patch(`/api/applications/${applicationId}`, { review_hidden_fields: hidden });
      setStandardHidden(hidden);
      reviewView.setHidden(null);
      toast.success(t("standardReviewViewSaved"), { compactTitle: t("saveStandardReviewView") });
      onStandardViewSaved?.();
    } catch (error) {
      showErrorToast(error, t("saveStandardReviewView"));
    } finally {
      setSavingStandardView(false);
    }
  }

  function startEdit() {
    setEditValues({ ...response.responses });
    setEditErrors({});
    setEditing(true);
  }

  function handleEditFieldChange(key: string, value: FieldValue) {
    setEditValues((prev) => ({ ...prev, [key]: value }));
    setEditErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function handleEditFieldBlur(field: TemplateField, value: FieldValue) {
    if (isLeftBlank(value)) return;
    const message = validateFieldOnBlur(field, value, t, lang);
    setEditErrors((previous) => {
      const next = { ...previous };
      if (message) next[field.key] = message;
      else delete next[field.key];
      return next;
    });
  }

  async function saveEdit() {
    const errors: Record<string, string> = {};
    for (const field of answerFields) {
      if (field.section_key === LOGISTICS_SECTION_KEY) continue;
      const message = validateFieldOnBlur(field, editValues[field.key], t, lang);
      if (message) errors[field.key] = message;
    }
    setEditErrors(errors);
    if (Object.keys(errors).length) {
      document.getElementById(templateFieldId(Object.keys(errors)[0], applicationId))?.focus();
      return;
    }
    setSavingEdit(true);
    try {
      await api.put(`/api/responses/${response.id}`, { responses: editValues });
      await onChanged();
      if (stillShown()) setEditing(false);
      toast.success(t("answersUpdated"), { compactTitle: t("saveAnswers") });
    } catch (err) {
      const nextErrors = fieldErrorsFromApi(err, t, answerFields, lang);
      if (stillShown()) setEditErrors(nextErrors);
      const firstInvalid = stillShown() && answerFields.find((field) => nextErrors[field.key]);
      if (firstInvalid) {
        requestAnimationFrame(() => {
          document.getElementById(templateFieldId(firstInvalid.key, applicationId))?.focus();
        });
      }
      const summary = validationErrorSummary(nextErrors, answerFields, lang);
      const serverMessage = apiErrorText(err, t, "");
      showErrorToast(err, t("couldNotSaveAnswers"), {
        ...(summary || serverMessage
          ? {
              description: [serverMessage, summary].filter(Boolean).join("\n"),
              ...(summary ? { autopilot: { expand: 0, collapse: 0 } } : {}),
            }
          : undefined),
        compactTitle: t("saveAnswers"),
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function run(
    label: string,
    fn: () => Promise<unknown>,
    options: RunOptions = {},
  ): Promise<boolean> {
    setBusy(true);
    try {
      await fn();
      if (options.nextStatus) {
        updateModalStatus(options.nextStatus);
        if (stillShown()) setReturnOnSend(options.nextReturnOnSend ?? false);
      }
      if (options.refresh !== false) await onChanged();
      if (options.notify) options.notify();
      else toast.success(label, { compactTitle: t("toastDecisions") });
      return stillShown();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("actionFailed")), t("toastDecisions"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveStaffNotes() {
    setSavingNotes(true);
    try {
      await api.patch(`/api/responses/${response.id}/staff-notes`, {
        staff_notes: staffNotes.trim() || null,
      });
      await onChanged();
      toast.success(t("staffNotesSaved"), { compactTitle: t("saveNotes") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveNotes")), t("saveNotes"));
    } finally {
      setSavingNotes(false);
    }
  }

  async function saveRejectionReason(value: string) {
    setSavingReason(true);
    try {
      const reason = value.trim() || null;
      await api.patch(`/api/responses/${response.id}/rejection-reason`, { reason });
      if (stillShown()) setRejectionReason(reason);
      await onChanged();
      toast.success(t("rejectionReasonSaved"), { compactTitle: t("toastDecisions") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("actionFailed")), t("toastDecisions"));
    } finally {
      setSavingReason(false);
    }
  }

  const st = modalStatus;
  // A draft has nothing to score.
  const canScore = canReview && st !== "draft";
  const reviewedByMe = response.reviews.some(
    (review) => review.author_id === me?.id && review.score != null,
  );
  const activeFile = Math.min(activeFileIndex, Math.max(files.length - 1, 0));
  const canRevealReviews = canManage;
  const candidateNavigation = onNavigate ? (
    <>
      <IconButton
        type="button"
        variant="ghost"
        className="text-muted-foreground"
        disabled={!canGoPrev}
        onClick={() => onNavigate("prev")}
        label={t("previousCandidate")}
      >
        <CaretLeftIcon aria-hidden="true" />
      </IconButton>
      <IconButton
        type="button"
        variant="ghost"
        className="text-muted-foreground"
        disabled={!canGoNext}
        onClick={() => onNavigate("next")}
        label={t("nextCandidate")}
      >
        <CaretRightIcon aria-hidden="true" />
      </IconButton>
    </>
  ) : null;
  const showEditAction = canEdit && Boolean(template?.length);
  const showExportAction = canExport && answerFields.length > 0;
  const copyResponseLink = () => {
    const tab =
      response.status === "review" || response.status === "waitlist"
        ? response.status
        : response.status.endsWith("_internal")
          ? "outbox"
          : "sent";
    const url = new URL(`/applications/${applicationId}`, window.location.origin);
    url.searchParams.set("tab", tab);
    url.searchParams.set("response", String(response.id));
    void navigator.clipboard.writeText(url.href).then(
      () => toast.success(t("copied")),
      () => toast.error(t("couldNotCopyResponseLink")),
    );
  };
  // None can be undone from here, so they are confirmed in place (H13, H15).
  const pendingConfirmation =
    confirming === "revoke" && (st === "accepted" || st === "confirmed")
      ? "revoke"
      : confirming === "reaccept" && (st === "rejected" || st === "declined" || st === "expired")
        ? "reaccept"
        : confirming === "decline" && canOverride && st === "accepted"
          ? "decline"
          : null;
  const decisionMenu = canDecide ? (
    <DecisionMenu
      status={st}
      returnOnSend={returnOnSend}
      busy={busy || pendingConfirmation !== null}
      run={run}
      responseId={response.id}
      canOverride={canOverride}
      onRequestRevoke={() => {
        setReviewPage("application");
        setConfirming("revoke");
      }}
      onRequestReaccept={() => {
        setReviewPage("application");
        setConfirming("reaccept");
      }}
      onRequestDecline={() => {
        setReviewPage("application");
        setConfirming("decline");
      }}
      onAccepted={showApplicantAcceptedToast}
      waves={decisionWaves}
    />
  ) : undefined;
  const showInlineReview = canScore && !inlineReviewHidden;

  // `hideInline`: following an answer's external link leaves the review task, so the inline
  // composer yields to the popup until it closes. The panel's own button keeps both.
  async function openReviewWindow(options: { hideInline?: boolean } = {}) {
    const existingWindow = reviewWindowRef.current;
    if (existingWindow && !existingWindow.closed) {
      existingWindow.focus();
      if (options.hideInline) setInlineReviewHidden(true);
      return;
    }
    reviewWindowRef.current = null;
    const url = new URL(
      `/review-popup/${response.id}?applicationId=${applicationId}`,
      window.location.origin,
    ).toString();
    const opened = await openCompanionWindow({
      url,
      title: response.name ?? response.email,
      name: `hackos-review-window-${applicationId}`,
      width: 420,
      height: 620,
      onClosed: () => setInlineReviewHidden(false),
    });
    if (opened) {
      reviewWindowRef.current = opened;
      if (options.hideInline) setInlineReviewHidden(true);
    } else toast.error(t("reviewWindowBlocked"), t("toastOpenReview"));
  }

  function handleAnswerLinkClick() {
    if (canScore && windowOnLinks && window.matchMedia("(min-width: 1024px)").matches) {
      void openReviewWindow({ hideInline: true });
    }
  }

  function showApplicantAcceptedToast() {
    toast.action(t("applicantAccepted"), {
      compactTitle: t("toastAcceptApplicant"),
      undo: () => void undoAcceptance(),
    });
  }
  async function undoAcceptance() {
    if (mountedRef.current) setBusy(true);
    try {
      await api.post(`/api/responses/${response.id}/revert-decision`, { decision: "review" });
      if (mountedRef.current) updateModalStatus("review");
      // The record behind the dialog shows the status too, and stays after it closes.
      void onChangedRef.current();
      toast.success(t("acceptanceUndone"), { compactTitle: t("toastUndoAcceptance") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("actionFailed")), t("toastUndoAcceptance"));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  const reviewComposerProps: ReviewComposerProps = {
    responseId: response.id,
    myScore: reviewDraft.score,
    onScoreChange: reviewDraft.setScore,
    myNotes: reviewDraft.notes,
    onNotesChange: reviewDraft.setNotes,
    reviewSaveState: reviewDraft.saveState,
    onOpenReviewWindow: () => void openReviewWindow(),
    windowOnLinks,
    onWindowOnLinksChange: changeWindowOnLinks,
    dockSide: files.length > 0 ? fileViewerSide : undefined,
  };

  const effectiveViewerSide = fileViewerPreviewSide ?? fileViewerSide;

  return (
    <FileViewerDocking
      side={fileViewerSide}
      onSideChange={changeFileViewerSide}
      onDraggingChange={setFileViewerDragging}
      onPreviewSideChange={setFileViewerPreviewSide}
      overlay={
        files.length > 0 ? (
          <div
            className={cn(
              "grid h-full gap-4",
              showInlineReview ? "grid-rows-[minmax(0,1fr)_auto]" : "grid-rows-[minmax(0,1fr)]",
            )}
          >
            <ApplicationFileViewer
              files={files}
              activeIndex={activeFile}
              side={fileViewerSide}
              onIndexChange={setActiveFileIndex}
              onSideChange={changeFileViewerSide}
              className="h-full"
            />
            {showInlineReview && <ReviewPanelCard {...reviewComposerProps} />}
          </div>
        ) : undefined
      }
    >
      <Modal
        open={open}
        onOpenChange={(o) => !o && !fileViewerDragging && onClose()}
        size="xl"
        floatingFocus={desktopFloating && (canScore || files.length > 0)}
        className={cn(
          "max-h-[calc(100dvh-2rem)] gap-3 overflow-visible sm:max-h-[90dvh] sm:max-w-4xl 2xl:h-[min(90vh,54rem)] 2xl:transition-[left,right] motion-reduce:transition-none",
          files.length > 0 &&
            (effectiveViewerSide === "left" ? "2xl:left-[31rem]" : "2xl:right-[31rem]"),
        )}
        icon={FileTextIcon}
        title={response.name ?? response.email}
        description={response.name ? response.email : undefined}
        headerNavigation={candidateNavigation}
        headerActions={
          <div className="flex w-full min-w-0 items-center gap-1 sm:w-auto sm:justify-end">
            {onNavigate && (
              <div className="hidden items-center gap-1 sm:flex">{candidateNavigation}</div>
            )}
            {decisionMenu}
            {editing && (
              <Button
                type="button"
                variant="outline"
                loading={savingEdit}
                onClick={() => void saveEdit()}
              >
                {t("saveAnswers")}
              </Button>
            )}
            <MoreMenu variant="ghost" menuClassName="min-w-52">
              <DropdownMenuItem onSelect={copyResponseLink}>
                <LinkIcon aria-hidden="true" />
                {t("copyResponseLink")}
              </DropdownMenuItem>
              {showEditAction && !editing && (
                <DropdownMenuItem onSelect={startEdit}>
                  <PencilSimpleIcon aria-hidden="true" />
                  {t("editAnswers")}
                </DropdownMenuItem>
              )}
              {showExportAction && (
                <DropdownMenuItem
                  onSelect={() => void exportAnswers(response, answerFields, answerValues, lang, t)}
                >
                  <DownloadSimpleIcon aria-hidden="true" />
                  {t("exportAnswers")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{t("viewMenuLabel")}</DropdownMenuLabel>
              <DropdownMenuCheckboxItem
                checked={viewAll || editing}
                disabled={editing}
                onCheckedChange={(checked) => setViewAll(checked === true)}
              >
                {t("viewAllDetails")}
              </DropdownMenuCheckboxItem>
              <ReviewViewMenu
                groups={groupApplicationFields(answerFields, answerSections)}
                hidden={reviewView.hidden}
                customized={reviewView.customized}
                lang={lang}
                disabled={editing}
                onChange={reviewView.setHidden}
                onSaveStandard={canManage ? saveStandardView : undefined}
                savingStandard={savingStandardView}
              />
            </MoreMenu>
            <div className="ms-auto flex shrink-0 items-center gap-(--space-related) sm:hidden">
              <ReviewStatus st={st} returnOnSend={returnOnSend} t={t} />
            </div>
          </div>
        }
        floatingContent={
          <>
            {files.length > 0 && (
              <ApplicationFileViewerPanel
                files={files}
                activeIndex={activeFile}
                side={fileViewerSide}
                onIndexChange={setActiveFileIndex}
                onSideChange={changeFileViewerSide}
                reviewContent={
                  showInlineReview ? <ReviewPanelCard {...reviewComposerProps} /> : undefined
                }
              />
            )}
            {showInlineReview && (
              <div className={cn("hidden lg:block", files.length > 0 && "2xl:hidden")}>
                <FloatingReviewPanel {...reviewComposerProps} />
              </div>
            )}
          </>
        }
      >
        {pendingConfirmation && reviewPage === "application" && (
          // Zero-height and sticky, so the confirmation floats instead of pushing the record down.
          <div className="sticky top-0 z-sticky h-0">
            <div className="bg-popover pb-(--space-related)">
              {pendingConfirmation === "revoke" && (
                <InlineConfirm
                  title={t("revokeSpot")}
                  description={t("revokeSpotWarning")}
                  cancelLabel={t("cancel")}
                  confirmLabel={t("revokeSpot")}
                  destructive
                  pending={busy}
                  onCancel={() => setConfirming(null)}
                  onConfirm={() => {
                    // A failure keeps the confirmation open beside its toast (H13).
                    void run(t("spotRevoked"), () =>
                      api.post(`/api/responses/${response.id}/revoke-spot`),
                    ).then((done) => done && setConfirming(null));
                  }}
                />
              )}
              {pendingConfirmation === "decline" && (
                <InlineConfirm
                  title={t("declineOverride")}
                  description={t("declineOverrideWarning")}
                  cancelLabel={t("cancel")}
                  confirmLabel={t("declinePlace")}
                  destructive
                  pending={busy}
                  onCancel={() => setConfirming(null)}
                  onConfirm={() => {
                    void run(
                      t("spotDeclined"),
                      () => api.post(`/api/responses/${response.id}/decline`),
                      { refresh: false, nextStatus: "declined" },
                    ).then((done) => done && setConfirming(null));
                  }}
                />
              )}
              {pendingConfirmation === "reaccept" && (
                <InlineConfirm
                  title={t("reaccept")}
                  description={t("reacceptWarning")}
                  cancelLabel={t("cancel")}
                  confirmLabel={t("reaccept")}
                  pending={busy}
                  onCancel={() => setConfirming(null)}
                  onConfirm={() => {
                    void run(
                      t("reaccepted"),
                      () => api.post(`/api/responses/${response.id}/re-accept`, undefined),
                      { refresh: false, nextStatus: "accepted" },
                    ).then((done) => done && setConfirming(null));
                  }}
                />
              )}
            </div>
          </div>
        )}
        <section className="space-y-4" aria-label={t("applicationFilesLabel")} tabIndex={-1}>
          {reviewPage === "reviews" ? (
            <ReviewsPage
              reviews={response.reviews}
              avgScore={response.avg_score}
              reviewCount={response.review_count}
              onBack={() => setReviewPage("application")}
            />
          ) : (
            <>
              <div
                className={cn(
                  "border-border border-b pb-3",
                  // On a phone the header holds the status, so this row can have nothing left.
                  !(
                    fmtScore(response.avg_score) ||
                    reviewedByMe ||
                    (canRevealReviews && response.review_count > 0)
                  ) && "max-sm:hidden",
                )}
              >
                <ReviewStatusRow
                  response={response}
                  st={st}
                  returnOnSend={returnOnSend}
                  reviewedByMe={reviewedByMe}
                  t={t}
                  canRevealReviews={canRevealReviews}
                  onShowReviews={() => setReviewPage("reviews")}
                />
              </div>

              <PreviousRejections rejections={response.previous_rejections ?? []} />

              {files.length > 0 && (
                <div className="grid gap-x-(--column-gap) gap-y-(--space-within-section) 2xl:hidden lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                  <section
                    className={cn(
                      "hidden min-w-0 space-y-4 lg:-ml-1 lg:block lg:max-h-[68vh] lg:overflow-y-auto lg:px-1",
                      fileViewerSide === "right" && "lg:order-2",
                    )}
                    aria-label={t("applicationFilesLabel")}
                  >
                    <ApplicationFileViewer
                      files={files}
                      activeIndex={activeFile}
                      side={fileViewerSide}
                      onIndexChange={setActiveFileIndex}
                      onSideChange={changeFileViewerSide}
                    />
                  </section>

                  <section
                    className={cn(
                      "min-w-0 space-y-4 lg:-ml-1 lg:max-h-[68vh] lg:overflow-y-auto lg:px-1",
                      fileViewerSide === "left" && "lg:order-2",
                    )}
                  >
                    <AnswersSection
                      applicationId={applicationId}
                      editing={editing}
                      setEditing={setEditing}
                      editValues={editValues}
                      setEditValues={setEditValues}
                      editErrors={editErrors}
                      onEditFieldChange={handleEditFieldChange}
                      onEditFieldBlur={handleEditFieldBlur}
                      savingEdit={savingEdit}
                      saveEdit={saveEdit}
                      answerFields={shownFields}
                      compactView={compactView}
                      answerSections={answerSections}
                      answerValues={answerValues}
                      response={response}
                      lang={lang}
                      onExternalLinkClick={handleAnswerLinkClick}
                    />
                  </section>
                </div>
              )}

              {files.length > 0 ? (
                <div className="hidden 2xl:block">
                  <AnswersSection
                    applicationId={applicationId}
                    editing={editing}
                    setEditing={setEditing}
                    editValues={editValues}
                    setEditValues={setEditValues}
                    editErrors={editErrors}
                    onEditFieldChange={handleEditFieldChange}
                    onEditFieldBlur={handleEditFieldBlur}
                    savingEdit={savingEdit}
                    saveEdit={saveEdit}
                    answerFields={shownFields}
                    compactView={compactView}
                    answerSections={answerSections}
                    answerValues={answerValues}
                    response={response}
                    lang={lang}
                    onExternalLinkClick={handleAnswerLinkClick}
                  />
                </div>
              ) : (
                <AnswersSection
                  applicationId={applicationId}
                  editing={editing}
                  setEditing={setEditing}
                  editValues={editValues}
                  setEditValues={setEditValues}
                  editErrors={editErrors}
                  onEditFieldChange={handleEditFieldChange}
                  onEditFieldBlur={handleEditFieldBlur}
                  savingEdit={savingEdit}
                  saveEdit={saveEdit}
                  answerFields={shownFields}
                  compactView={compactView}
                  answerSections={answerSections}
                  answerValues={answerValues}
                  response={response}
                  lang={lang}
                  onExternalLinkClick={handleAnswerLinkClick}
                />
              )}

              {(st === "rejected_internal" || st === "rejected") &&
                (rejectionReason || (canDecide && st === "rejected_internal")) && (
                  <RejectionReasonCard
                    key={response.id}
                    reason={rejectionReason ?? ""}
                    editable={canDecide && st === "rejected_internal"}
                    language={response.user_language}
                    saving={savingReason}
                    onSave={saveRejectionReason}
                  />
                )}

              {canReview && (
                <StaffNotesCard
                  staffNotes={staffNotes}
                  setStaffNotes={setStaffNotes}
                  savingNotes={savingNotes}
                  saveStaffNotes={saveStaffNotes}
                />
              )}

              {showInlineReview && (
                <div className="lg:hidden">
                  <InlineReviewPanel {...reviewComposerProps} />
                </div>
              )}
              <AuditHistory kind="response" id={response.id} />
              {showInlineReview && (
                <div
                  aria-hidden="true"
                  className={cn(
                    "hidden h-(--review-composer-clearance) lg:block",
                    files.length > 0 && "2xl:hidden",
                  )}
                />
              )}
            </>
          )}
        </section>
      </Modal>
    </FileViewerDocking>
  );
}

/** The applicant's answers: read-only grouped-by-section view, an inline
 *  edit form (APPLICATIONS_EDIT_RESPONSE), or a raw key/value fallback when
 *  the form has no template. */
