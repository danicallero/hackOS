"use client";

// Collaborative evaluation form (H36): field-level last-write-wins saves,
// conflict reconciliation, judge presence and offline handling. The rules it
// shares with the reviews-overview detail live in lib/attempt-review.ts.

import { EVENTS } from "@hackos/shared/events";
import type { Question } from "@hackos/shared/questions";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { ListChecksIcon } from "@phosphor-icons/react/dist/csr/ListChecks";
import { WifiSlashIcon } from "@phosphor-icons/react/dist/csr/WifiSlash";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { IconButton } from "@/components/common/icon-button";
import { QuestionField } from "@/components/common/question-field";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { overlayVariants } from "@/components/ui/surface";
import { Textarea } from "@/components/ui/textarea";
import { useEventSource } from "@/hooks/use-event-source";
import { useSaveMade } from "@/hooks/use-save-made";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { changedFieldLabel, requiredUnanswered, unanswered } from "@/lib/attempt-review";
import { type Challenge, textForDisplay } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { collaborationState } from "@/lib/judging-workspace";
import { type Answers, normalizeAnswers } from "@/lib/question-answers";
import type {
  AttemptReviewVersion,
  JudgingSession,
  QueueEntry,
  ReviewFieldLease,
} from "@/lib/queue";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { EMPTY_PANEL, entryLabel } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { JudgingEmptyState } from "./judging-empty-state";
import { type JudgingApi, useJudgingSource } from "./judging-source";

/** Quiet period after the last edit before a draft is saved (H36). */
const AUTOSAVE_DEBOUNCE_MS = 800;
/** Refresh cadence of the focused field lease; the server expires an abandoned one in 30 s. */
const LEASE_REFRESH_MS = 10_000;

function isTextQuestion(question: Question): boolean {
  return question.kind === "short_text" || question.kind === "long_text";
}

/** Fields whose save needs a lease: notes and free-text criteria (H36, #850). */
function leasedFields(pending: Map<string, unknown>, panel: Question[]): string[] {
  return [...pending.keys()].filter(
    (field) =>
      field === "notes" ||
      panel.some((question) => isTextQuestion(question) && field === `scores.${question.key}`),
  );
}

/**
 * Saves edits still pending when the form leaves an entry (#1014), so moving
 * to another team never drops them. One attempt only: a field leased by
 * another judge rejects it, and the caller reports that instead of retrying.
 */
async function flushPendingEdits(
  api: JudgingApi,
  entryId: number,
  pending: Map<string, unknown>,
  panel: Question[],
) {
  const textFields = leasedFields(pending, panel);
  for (const field of textFields) await api.acquireReviewFieldLease(entryId, field);
  const scores: Answers = {};
  for (const [field, value] of pending) {
    if (field.startsWith("scores.")) scores[field.slice(7)] = value as Answers[string];
  }
  await api.saveReview(entryId, {
    scores,
    ...(pending.has("notes") ? { notes: pending.get("notes") } : {}),
    submit: false,
  });
  for (const field of textFields) {
    await api.releaseReviewFieldLease(entryId, field).catch(() => undefined);
  }
}

export function ReviewForm({
  entry,
  challenge,
  panel: roomPanel,
  roomId,
  canJudge,
  onClose,
  standalone = false,
  onUnsavedEditsAtRisk,
}: {
  entry: QueueEntry;
  challenge: Challenge | null;
  /**
   * The room's own judging form (H46). A room serving a shared queue scores
   * every team with one merged form, whichever of the group's challenges they
   * applied to, so it wins over the challenge's own panel; for a
   * one-challenge queue the two are the same list.
   */
  panel?: Question[] | null;
  roomId: number | null;
  canJudge: boolean;
  /** Shows a close button; omit when the form is always on the page. */
  onClose?: () => void;
  /** Rendered alone in its own window, without the project beside it. */
  standalone?: boolean;
  /**
   * Reports edits that cannot be saved right now (failed save, conflict or
   * offline), so the page can confirm before switching entries (#1014).
   */
  onUnsavedEditsAtRisk?: (atRisk: boolean) => void;
}) {
  const { t, language } = useLocale();
  const { api, reviewScope } = useJudgingSource();
  const entryId = entry.id;
  const panel = roomPanel ?? challenge?.judging_panel_criteria ?? EMPTY_PANEL;
  const [scores, setScores] = useState<Answers>({});
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<string>("draft");
  const [sessions, setSessions] = useState<JudgingSession[]>([]);
  const [leases, setLeases] = useState<ReviewFieldLease[]>([]);
  const [ownedFields, setOwnedFields] = useState<Set<string>>(() => new Set());
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [versions, setVersions] = useState<AttemptReviewVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const savedScoresRef = useRef<Record<string, unknown>>({});
  const pendingFieldsRef = useRef(new Map<string, unknown>());
  const savingRef = useRef(false);
  const reviewStampRef = useRef<string | null>(null);
  // The entry this instance currently shows; async results requested for any
  // other entry are dropped (#1014).
  const currentEntryRef = useRef<number | undefined>(undefined);
  const panelRef = useRef(panel);
  panelRef.current = panel;
  const [conflict, setConflict] = useState(false);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [externalUpdate, setExternalUpdate] = useState<string | null>(null);
  const [confirmingSubmit, setConfirmingSubmit] = useState(false);
  const requiredUnansweredCount = requiredUnanswered(panel, scores);
  const missing = unanswered(panel, scores);
  // The companion window reads the team's status once, so only the room can tell.
  const notStarted = !standalone && entry.status === "in_room";
  const endsTurn = entry.status === "in_room" || entry.status === "presenting";
  const fieldLabel = useCallback(
    (field: string) => changedFieldLabel(field, panel, t, language),
    [language, panel, t],
  );

  useEffect(() => {
    const markOnline = () => setOnline(true);
    const markOffline = () => setOnline(false);
    window.addEventListener("online", markOnline);
    window.addEventListener("offline", markOffline);
    return () => {
      window.removeEventListener("online", markOnline);
      window.removeEventListener("offline", markOffline);
    };
  }, []);

  const loadRemote = useCallback(
    async (external = false) => {
      if (!entryId) return;
      const [review, activeSessions, reviewVersions, activeLeases] = await Promise.all([
        api.getReview(entryId),
        api.getSessions(entryId),
        api.getReviewVersions(entryId),
        api.getReviewFieldLeases(entryId),
      ]);
      if (currentEntryRef.current !== entryId) return;
      setSessions(activeSessions);
      setVersions(reviewVersions);
      setLeases(activeLeases);
      const remoteStamp = review.updated_at ?? review.created_at ?? JSON.stringify(review);
      if (external && (savingRef.current || remoteStamp === reviewStampRef.current)) return;
      if (external && dirtyRef.current) {
        setConflict(true);
        return;
      }
      savedScoresRef.current = review.scores ?? {};
      setScores(normalizeAnswers(panel, review.scores));
      setNotes(review.notes ?? "");
      setStatus(review.status);
      reviewStampRef.current = remoteStamp;
      pendingFieldsRef.current.clear();
      dirtyRef.current = false;
      setDirty(false);
      setConflict(false);
      if (external) {
        const last = reviewVersions.at(-1);
        setExternalUpdate(
          last?.changed_fields.map(fieldLabel).join(", ") ?? t("evaluationUpdatedElsewhere"),
        );
      }
    },
    [api, fieldLabel, entryId, panel, t],
  );

  const loadInitialReview = useEffectEvent(() => loadRemote());

  useEffect(() => {
    if (!entryId) return;
    let cancelled = false;
    currentEntryRef.current = entryId;
    setLoading(true);
    setSaveError(null);
    setOwnedFields(new Set());
    setFocusedField(null);
    dirtyRef.current = false;
    setDirty(false);
    setConflict(false);
    setExternalUpdate(null);
    void Promise.all([
      loadInitialReview(),
      canJudge
        ? api.openSession(entryId, roomId ?? undefined).catch(() => null)
        : Promise.resolve(null),
    ])
      .catch((err) => {
        if (!cancelled) setSaveError(apiErrorText(err, t, t("couldNotLoadReview")));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      currentEntryRef.current = undefined;
      // #1014: leaving the entry (switch or unmount) saves what the autosave
      // debounce or a failed save still holds instead of discarding it.
      const pending = new Map(pendingFieldsRef.current);
      pendingFieldsRef.current.clear();
      dirtyRef.current = false;
      const flushed =
        canJudge && pending.size > 0
          ? flushPendingEdits(api, entryId, pending, panelRef.current).catch(() => {
              toast.error(t("couldNotSaveReview"), { compactTitle: t("saveReview") });
            })
          : Promise.resolve();
      if (canJudge) void flushed.then(() => api.closeSession(entryId)).catch(() => undefined);
    };
  }, [api, entryId, canJudge, roomId, t]);

  const refreshLeases = useCallback(
    async (id: number) => {
      const activeLeases = await api.getReviewFieldLeases(id).catch(() => null);
      if (activeLeases && currentEntryRef.current === id) setLeases(activeLeases);
    },
    [api],
  );

  const acquireField = useCallback(
    async (field: string) => {
      if (!entryId || !canJudge) return;
      setFocusedField(field);
      try {
        const lease = await api.acquireReviewFieldLease(entryId, field);
        if (currentEntryRef.current !== entryId) return;
        setLeases((current) => [...current.filter((item) => item.field !== field), lease]);
        setOwnedFields((current) => new Set(current).add(field));
      } catch {
        if (currentEntryRef.current !== entryId) return;
        setOwnedFields((current) => {
          const next = new Set(current);
          next.delete(field);
          return next;
        });
        void refreshLeases(entryId);
      }
    },
    [api, canJudge, entryId, refreshLeases],
  );

  const releaseField = useCallback(
    async (field: string) => {
      if (!entryId) return;
      setFocusedField((current) => (current === field ? null : current));
      // H36: blur must not release a text edit before its autosave commits.
      if (pendingFieldsRef.current.has(field)) return;
      setOwnedFields((current) => {
        const next = new Set(current);
        next.delete(field);
        return next;
      });
      try {
        await api.releaseReviewFieldLease(entryId, field);
      } finally {
        void refreshLeases(entryId);
      }
    },
    [api, entryId, refreshLeases],
  );

  // Refresh only the focused lease. PostgreSQL owns expiry, so this stops on
  // an abandoned tab and another judge can acquire the field within 30s.
  useEffect(() => {
    if (!entryId || !focusedField || !ownedFields.has(focusedField)) return;
    const timer = window.setInterval(() => void acquireField(focusedField), LEASE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [acquireField, entryId, focusedField, ownedFields]);

  useEventSource(entry && entryId ? reviewScope(entryId) : "", {
    events: [EVENTS.QUEUE_REVIEW_CHANGED],
    enabled: entry != null,
    onEvent: () => void loadRemote(true),
  });

  const save = useCallback(
    async (submit = false, announce = true) => {
      if (!entryId || !online || savingRef.current) return;
      savingRef.current = true;
      setSaving(true);
      setSaveError(null);
      try {
        // H36: send only local edits so untouched fields never require a
        // lease or overwrite another judge's answers. Reclaim expired leases
        // before retrying; an active owner still blocks the write.
        const pending = new Map(pendingFieldsRef.current);
        const scorePatch: Answers = {};
        if (submit) {
          for (const question of panel) {
            const score = scores[question.key];
            if (
              !isTextQuestion(question) &&
              savedScoresRef.current[question.key] === undefined &&
              score !== ""
            ) {
              scorePatch[question.key] = score;
            }
          }
        }
        const textFields = leasedFields(pending, panel);
        for (const field of textFields) await api.acquireReviewFieldLease(entryId, field);
        for (const [field, value] of pending) {
          if (field.startsWith("scores.")) scorePatch[field.slice(7)] = value as Answers[string];
        }
        const review = await api.saveReview(entryId, {
          scores: scorePatch,
          ...(pending.has("notes") ? { notes: pending.get("notes") } : {}),
          submit,
        });
        if (currentEntryRef.current !== entryId) return;
        for (const [field, value] of pending) {
          if (pendingFieldsRef.current.get(field) === value) pendingFieldsRef.current.delete(field);
        }
        savedScoresRef.current = review.scores ?? savedScoresRef.current;
        setStatus(review.status);
        reviewStampRef.current = review.updated_at ?? review.created_at ?? JSON.stringify(review);
        dirtyRef.current = pendingFieldsRef.current.size > 0;
        setDirty(dirtyRef.current);
        setConflict(false);
        for (const field of textFields) {
          if (field !== focusedField) await releaseField(field);
        }
        const reviewVersions = await api.getReviewVersions(entryId);
        if (currentEntryRef.current !== entryId) return;
        setVersions(reviewVersions);
        if (announce)
          toast.success(submit ? t("reviewSubmitted") : t("draftSaved"), {
            compactTitle: t("saveReview"),
          });
      } catch (err) {
        if (currentEntryRef.current !== entryId) return;
        const fallback = t("couldNotSaveReview");
        const message = apiErrorText(err, t, fallback);
        setSaveError(message);
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [api, entryId, focusedField, online, panel, releaseField, scores, t],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: H36 notes edits restart the debounce while already dirty.
  useEffect(() => {
    if (!dirty || saving || saveError || !online || !canJudge || conflict) return;
    const timer = window.setTimeout(() => void save(false, false), AUTOSAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [canJudge, conflict, dirty, online, save, saveError, saving, notes]);

  // #1014: a failed save stays visible (and pauses autosave) until a save
  // succeeds, rather than clearing on the next keystroke and retrying silently.
  const atRisk = dirty && (saveError != null || conflict || !online);
  useEffect(() => {
    if (!onUnsavedEditsAtRisk) return;
    onUnsavedEditsAtRisk(atRisk);
    return () => onUnsavedEditsAtRisk(false);
  }, [atRisk, onUnsavedEditsAtRisk]);
  useUnsavedChangesGuard(canJudge && dirty);

  const syncState = collaborationState({ online, saving, conflict, dirty });
  const saveMade = useSaveMade(saveError ? "error" : syncState);
  const syncLabel = {
    saving: t("saveStateSaving"),
    saved: t("saved"),
    offline: t("collaborationOffline"),
    conflict: t("collaborationConflict"),
    unsaved: t("unsavedChanges"),
  }[syncState];
  const lockedMessage = (field: string) => {
    if (ownedFields.has(field)) return null;
    const lease = leases.find((item) => item.field === field);
    if (!lease) return null;
    const name = `${lease.name ?? t("judgeFallback")} ${lease.surname ?? ""}`.trim();
    return t("reviewFieldEditingBy", { judge: name });
  };
  const textFieldReadOnly = (field: string) => canJudge && !ownedFields.has(field);

  // Same shape as the application review: the project in a centered window and
  // the evaluation docked beside it on wide screens, below it on narrow ones.
  const renderPanel = (floating: boolean, fill = false, column = false) => (
    <aside
      {...judgingAnchor(JUDGING_ANCHORS.review, entryId)}
      aria-label={t("scoring")}
      data-dialog-floating={floating ? "" : undefined}
      className={cn(
        floating
          ? [
              overlayVariants({ elevation: "modal" }),
              "fixed top-[5vh] bottom-[5vh] left-[calc(50%+12rem)] z-overlay w-[min(26rem,calc(50vw-12rem-1rem))] border border-border/60 bg-popover",
            ]
          : fill
            ? "h-dvh"
            : column
              ? "h-full"
              : "rounded-surface border border-border/60",
        !floating && "relative",
        "flex min-h-0 flex-col overflow-hidden",
      )}
    >
      <header
        className={cn(
          "flex shrink-0 items-center gap-3 border-b",
          column ? "h-10 px-0" : "min-h-12 px-4 py-2",
        )}
      >
        <h2
          className={cn(
            "mr-auto truncate font-semibold",
            column ? "text-sm leading-5" : "text-base leading-6",
          )}
        >
          {fill ? entryLabel(entry, t) : t("scoring")}
        </h2>
        {/* H36: who else is scoring this card right now. */}
        {sessions.length > 0 && (
          <ul aria-label={t("activeJudges")} className="flex -space-x-1.5">
            {sessions.map((session) => {
              const name = `${session.name ?? t("judgeFallback")} ${session.surname ?? ""}`.trim();
              return (
                <li
                  key={session.id}
                  title={name}
                  className="bg-muted text-muted-foreground ring-background flex size-7 items-center justify-center rounded-full text-xs font-medium ring-2"
                >
                  <span aria-hidden="true">{initials(name)}</span>
                  <span className="sr-only">{name}</span>
                </li>
              );
            })}
          </ul>
        )}
        {column && onClose && (
          <IconButton
            type="button"
            variant="ghost"
            className="text-muted-foreground"
            onClick={onClose}
            label={t("close")}
          >
            <XIcon aria-hidden="true" />
          </IconButton>
        )}
      </header>
      <div
        className={cn(
          column ? "py-4" : "p-4 pb-20",
          (floating || fill || column) && "min-h-0 flex-1 overflow-y-auto overscroll-contain",
        )}
      >
        {loading ? (
          // Criteria-shaped frame so the form replacing it does not change the panel's height (H72).
          <div aria-busy="true" className="space-y-5">
            {Array.from({ length: Math.max(panel.length, 3) }, (_, n) => `criterion-${n}`).map(
              (key) => (
                <Skeleton key={key} className="h-20 w-full" />
              ),
            )}
            <Skeleton className="h-24 w-full" />
          </div>
        ) : panel.length === 0 ? (
          <JudgingEmptyState
            className="flex-1"
            icon={ListChecksIcon}
            title={t("noJudgingCriteria")}
          />
        ) : (
          <div className="space-y-5">
            <div
              {...judgingAnchor(JUDGING_ANCHORS.criteria)}
              // Criteria read as rows of one form, not a box per question.
              className="divide-border/60 divide-y *:rounded-none *:border-0 *:px-0 *:py-4"
            >
              {panel.map((question) => (
                <QuestionField
                  key={question.key}
                  question={question}
                  value={scores[question.key]}
                  disabled={!canJudge}
                  readOnly={isTextQuestion(question) && textFieldReadOnly(`scores.${question.key}`)}
                  lockedMessage={
                    isTextQuestion(question) ? lockedMessage(`scores.${question.key}`) : null
                  }
                  onFocus={
                    isTextQuestion(question)
                      ? () => void acquireField(`scores.${question.key}`)
                      : undefined
                  }
                  onBlur={
                    isTextQuestion(question)
                      ? () => void releaseField(`scores.${question.key}`)
                      : undefined
                  }
                  onChange={(value) => {
                    setScores((current) => ({ ...current, [question.key]: value }));
                    pendingFieldsRef.current.set(`scores.${question.key}`, value);
                    dirtyRef.current = true;
                    setDirty(true);
                    setExternalUpdate(null);
                  }}
                />
              ))}
            </div>
            <div className="space-y-2" {...judgingAnchor(JUDGING_ANCHORS.notes)}>
              <Label htmlFor="review-notes">{t("notesLabel")}</Label>
              <Textarea
                id="review-notes"
                value={notes}
                readOnly={textFieldReadOnly("notes")}
                onFocus={() => void acquireField("notes")}
                onBlur={() => void releaseField("notes")}
                onChange={(event) => {
                  setNotes(event.target.value);
                  pendingFieldsRef.current.set("notes", event.target.value);
                  dirtyRef.current = true;
                  setDirty(true);
                }}
                disabled={!canJudge}
                placeholder={t("privateJudgingNotes")}
              />
              {lockedMessage("notes") && (
                <p role="status" className="text-muted-foreground text-sm">
                  {lockedMessage("notes")}
                </p>
              )}
            </div>
            {versions.length > 0 && (
              <details className="rounded-control border p-3">
                <summary className="cursor-pointer type-label">
                  {t("evaluationVersionHistory")}
                </summary>
                <ol className="mt-3 space-y-2">
                  {[...versions].reverse().map((version) => (
                    <li key={version.id} className="text-muted-foreground text-sm">
                      <span className="text-foreground font-medium">
                        {`${version.name ?? t("judgeFallback")} ${version.surname ?? ""}`.trim()}
                      </span>{" "}
                      · {formatEventDate(version.created_at, language, "dateTime")} ·{" "}
                      {version.changed_fields.map(fieldLabel).join(", ")}
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </div>
        )}
      </div>
      <footer
        className={cn(
          "flex flex-wrap items-center justify-end gap-x-3 gap-y-2",
          column
            ? "bg-shell sticky bottom-0 border-t py-3"
            : "pointer-events-none absolute inset-x-0 bottom-0 px-4 pb-3 max-sm:[&>*]:px-3 [&>*]:pointer-events-auto",
        )}
      >
        {/* Raised states live in the footer, which never moves the criteria above it (H72). */}
        <div className="bg-background rounded-control w-full space-y-2 empty:hidden">
          {saveError && (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>{saveError}</span>
                {dirty && canJudge && (
                  <Button
                    variant="outline"
                    disabled={!online || saving}
                    onClick={() => void save(false)}
                  >
                    {t("retry")}
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
          {syncState === "offline" && (
            <Alert variant="warning" role="status">
              <AlertDescription>{t("offlineEvaluationPending")}</AlertDescription>
            </Alert>
          )}
          {syncState === "conflict" && (
            <Alert variant="destructive">
              <AlertDescription className="text-foreground">
                <p>{t("evaluationConflictDescription")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => void loadRemote(false)}>
                    {t("loadLatestEvaluation")}
                  </Button>
                  <Button onClick={() => void save(false)}>{t("keepMyEvaluation")}</Button>
                </div>
              </AlertDescription>
            </Alert>
          )}
          {externalUpdate && !conflict && (
            <p role="status" className="text-muted-foreground text-sm">
              {t("criterionUpdatedElsewhere", { fields: externalUpdate })}
            </p>
          )}
        </div>
        {/* H36: the save state and what is left sit by the buttons they concern. */}
        <span
          role="status"
          aria-live="polite"
          className="text-muted-foreground mr-auto inline-flex items-center gap-1.5 text-sm"
        >
          {syncState === "offline" && <WifiSlashIcon aria-hidden="true" className="size-4" />}
          {(syncState !== "saved" || saveMade) && syncLabel}
          {status === "submitted" && <ReviewStatusBadge status="submitted" />}
        </span>
        {requiredUnansweredCount > 0 && status !== "submitted" && (
          <span className="text-muted-foreground text-sm">
            {requiredUnansweredCount === 1
              ? t("requiredFieldUnansweredOne", { count: requiredUnansweredCount })
              : t("requiredFieldUnansweredOther", { count: requiredUnansweredCount })}
          </span>
        )}
        <Button
          {...judgingAnchor(JUDGING_ANCHORS.saveDraft, entryId)}
          variant="outline"
          disabled={!canJudge || !online || saving || loading}
          onClick={() => save(false)}
          loading={saving}
        >
          {status === "submitted" ? t("saveCorrection") : t("saveDraft")}
        </Button>
        {status !== "submitted" && (
          <Button
            {...judgingAnchor(JUDGING_ANCHORS.submitReview, entryId)}
            disabled={!canJudge || !online || saving || loading || requiredUnansweredCount > 0}
            variant={notStarted ? "outline" : "default"}
            onClick={() => {
              if (missing.length > 0 || notStarted) setConfirmingSubmit(true);
              else void save(true);
            }}
            loading={saving}
          >
            <CheckCircleIcon aria-hidden="true" className="size-4 max-sm:hidden" />
            {t("submitReview")}
          </Button>
        )}
      </footer>
      <AlertModal
        open={confirmingSubmit}
        onOpenChange={setConfirmingSubmit}
        title={t(missing.length > 0 ? "submitIncompleteReview" : "submitReview")}
        description={[
          notStarted && t("submitReviewNotStarted"),
          endsTurn && t("submitReviewEndsTurn"),
          t("submitReviewCorrectable"),
        ]
          .filter(Boolean)
          .join(" ")}
        cancelLabel={t("cancel")}
        confirmLabel={t("submitReview")}
        autoClose
        onConfirm={() => void save(true)}
      >
        {missing.length > 0 && (
          <div className="text-sm">
            <p className="font-medium">{t("unansweredCriteria")}</p>
            <ul className="mt-1 list-disc pl-5">
              {missing.map((question) => (
                <li key={question.key}>{textForDisplay(question.label, language)}</li>
              ))}
            </ul>
          </div>
        )}
      </AlertModal>
    </aside>
  );

  if (standalone) return renderPanel(false, true);

  return renderPanel(false, false, true);
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
