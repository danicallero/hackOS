"use client";

// H36

import { EVENTS } from "@hackos/shared/events";
import type { Question } from "@hackos/shared/questions";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { WifiSlashIcon } from "@phosphor-icons/react/dist/csr/WifiSlash";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useCallback, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { AvatarStack } from "@/components/common/avatar-stack";
import { ContextualError } from "@/components/common/contextual-error";
import { Disclosure } from "@/components/common/disclosure-button";
import { EmptyState } from "@/components/common/empty-state";
import { QuestionField } from "@/components/common/question-field";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { SkeletonForm, SkeletonRegion } from "@/components/common/skeletons";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Label } from "@/components/ui/label";
import { overlayVariants, surfaceVariants } from "@/components/ui/surface";
import { Textarea } from "@/components/ui/textarea";
import { useSaveMade } from "@/hooks/use-save-made";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { changedFieldLabel, requiredUnanswered, unanswered } from "@/lib/attempt-review";
import { type Challenge, textForDisplay } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { collaborationState } from "@/lib/judging-workspace";
import {
  type Answers,
  answerHasValue,
  answersTooLong,
  focusQuestion,
  missingAnswerKey,
  normalizeAnswers,
} from "@/lib/question-answers";
import type {
  AttemptReviewVersion,
  JudgingSession,
  QueueEntry,
  ReviewFieldLease,
} from "@/lib/queue";
import {
  type ReviewConflict,
  type ReviewEdit,
  type ReviewEdits,
  reviewPatch,
  unsentAnswers,
} from "@/lib/review-draft";
import { toast } from "@/lib/toast";
import { useEventSource } from "@/lib/use-event-source";
import { cn } from "@/lib/utils";
import { EMPTY_PANEL, entryLabel } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { useJudgingSource } from "./judging-source";
import { DroppedAnswersAlert, ReviewConflictAlert } from "./review-conflict-alert";
import { NotStartedNotice, OtherTeamInRoomNotice } from "./review-notices";
import { leasedFields, saveReviewEdits } from "./save-review-edits";
import { useReviewEdits } from "./use-review-edits";

/** H36 */
const AUTOSAVE_DEBOUNCE_MS = 800;
/** The server expires an abandoned lease in 30 s. */
const LEASE_REFRESH_MS = 10_000;

function isTextQuestion(question: Question): boolean {
  return question.kind === "short_text" || question.kind === "long_text";
}

export function ReviewForm({
  entry,
  challenge,
  panel: roomPanel,
  roomId,
  canJudge,
  onClose,
  past = false,
  teamInRoom = null,
  preparationSeconds = null,
  starting = false,
  onStart,
  standalone = false,
  onUnsavedEditsAtRisk,
}: {
  entry: QueueEntry;
  challenge: Challenge | null;
  /**
   * H46: a shared queue's room scores every team with one merged form, which wins
   * over the challenge's own panel.
   */
  panel?: Question[] | null;
  roomId: number | null;
  canJudge: boolean;
  onClose?: () => void;
  /** The team is no longer in the room, so the form names it. */
  past?: boolean;
  /** The team that is in the room instead of this one; `onClose` goes to its evaluation. */
  teamInRoom?: QueueEntry | null;
  preparationSeconds?: number | null;
  starting?: boolean;
  onStart?: () => void;
  standalone?: boolean;
  /** #1014 */
  onUnsavedEditsAtRisk?: (atRisk: boolean) => void;
}) {
  const { t, language } = useLocale();
  const { api, demo, reviewScope } = useJudgingSource();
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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitChecked, setSubmitChecked] = useState(false);
  const {
    actions: edits,
    dirty,
    kept,
    pendingRef,
    serverRef,
  } = useReviewEdits(entryId, entryLabel(entry, t), { stored: !demo && canJudge });
  // False until the server's version is read, and again whenever the connection is lost: pending
  // edits are saved only over a version they were compared with.
  const [synced, setSynced] = useState(false);
  const savingRef = useRef(false);
  const reviewStampRef = useRef<string | null>(null);
  // Async results for any other entry are dropped (#1014).
  const currentEntryRef = useRef<number | undefined>(undefined);
  const [conflict, setConflict] = useState<ReviewConflict | null>(null);
  const [dropped, setDropped] = useState<ReviewEdit[] | null>(null);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [externalUpdate, setExternalUpdate] = useState<string | null>(null);
  const [confirmingSubmit, setConfirmingSubmit] = useState(false);
  const requiredUnansweredCount = requiredUnanswered(panel, scores);
  const missing = unanswered(panel, scores);
  const [firstTooLong] = answersTooLong(panel, scores);
  const notStarted = entry.status === "in_room";
  const showsNotStarted = notStarted && canJudge && onStart !== undefined && !loading;
  const endsTurn = entry.status === "in_room" || entry.status === "presenting";
  const fieldLabel = useCallback(
    (field: string) => changedFieldLabel(field, panel, t, language),
    [language, panel, t],
  );

  useEffect(() => {
    const markOnline = () => {
      setOnline(true);
      setSaveError(null);
    };
    const markOffline = () => {
      setOnline(false);
      setSynced(false);
    };
    window.addEventListener("online", markOnline);
    window.addEventListener("offline", markOffline);
    return () => {
      window.removeEventListener("online", markOnline);
      window.removeEventListener("offline", markOffline);
    };
  }, []);

  const loadRemote = useCallback(
    async (external = false): Promise<ReviewConflict | null> => {
      const [review, activeSessions, reviewVersions, activeLeases] = await Promise.all([
        api.getReview(entryId),
        api.getSessions(entryId),
        api.getReviewVersions(entryId),
        api.getReviewFieldLeases(entryId),
      ]);
      if (currentEntryRef.current !== entryId) return null;
      setSynced(true);
      setSessions(activeSessions);
      setVersions(reviewVersions);
      setLeases(activeLeases);
      const remoteStamp = review.updated_at ?? review.created_at ?? JSON.stringify(review);
      if (external && (savingRef.current || remoteStamp === reviewStampRef.current)) return null;
      if (external && pendingRef.current.size > 0) {
        const kind = review.status === "submitted" ? "submitted" : "changed";
        setConflict(kind);
        return kind;
      }
      const restored = edits.restore(review, panel);
      const patch = reviewPatch(restored.edits);
      setScores(normalizeAnswers(panel, { ...review.scores, ...patch.scores }));
      setNotes(String(patch.notes ?? review.notes ?? ""));
      setStatus(review.status);
      reviewStampRef.current = remoteStamp;
      setConflict(restored.conflict);
      if (restored.dropped.length > 0) setDropped(restored.dropped);
      if (external) {
        const last = reviewVersions.at(-1);
        setExternalUpdate(
          last?.changed_fields.map(fieldLabel).join(", ") ?? t("evaluationUpdatedElsewhere"),
        );
      }
      return restored.conflict;
    },
    [api, edits, fieldLabel, entryId, panel, pendingRef, t],
  );

  const loadInitialReview = useEffectEvent(() => loadRemote());
  // H50: with `t` as a dependency, a change of language would close the evaluation and reopen it.
  const showLoadError = useEffectEvent((err: unknown) =>
    setSaveError(apiErrorText(err, t, t("couldNotLoadReview"))),
  );
  const sayNotSaved = useEffectEvent(() =>
    toast.error(t("couldNotSaveReview"), { compactTitle: t("saveReview") }),
  );

  useEffect(() => {
    if (!entryId) return;
    let cancelled = false;
    currentEntryRef.current = entryId;
    setLoading(true);
    setSaveError(null);
    setOwnedFields(new Set());
    setFocusedField(null);
    reviewStampRef.current = null;
    setSynced(false);
    setConflict(null);
    setDropped(null);
    setExternalUpdate(null);
    void Promise.all([
      loadInitialReview(),
      canJudge
        ? api.openSession(entryId, roomId ?? undefined).catch(() => null)
        : Promise.resolve(null),
    ])
      .catch((err) => {
        if (!cancelled) showLoadError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      currentEntryRef.current = undefined;
      // #1014
      const left = edits.leave();
      const flushed =
        canJudge && left.edits.size > 0
          ? saveReviewEdits(api, entryId, left).catch(() => sayNotSaved())
          : Promise.resolve();
      if (canJudge) void flushed.then(() => api.closeSession(entryId)).catch(() => undefined);
    };
  }, [api, edits, entryId, canJudge, roomId]);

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
      if (pendingRef.current.has(field)) return;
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
    [api, entryId, pendingRef, refreshLeases],
  );

  // Only the focused lease: PostgreSQL expires it, so another judge can take an
  // abandoned field.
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

  const syncWithServer = useCallback(async (): Promise<boolean> => {
    try {
      const found = await loadRemote(reviewStampRef.current !== null);
      if (currentEntryRef.current !== entryId) return false;
      setSaveError(null);
      return found === null;
    } catch (err) {
      if (currentEntryRef.current === entryId)
        setSaveError(apiErrorText(err, t, t("couldNotLoadReview")));
      return false;
    }
  }, [entryId, loadRemote, t]);

  const syncAgain = useEffectEvent(() => void syncWithServer());
  useEffect(() => {
    if (online && !synced && !loading && !saveError) syncAgain();
  }, [loading, online, saveError, synced]);

  const save = useCallback(
    async (submit = false, announce = true) => {
      if (!entryId || !online || savingRef.current) return;
      savingRef.current = true;
      setSaving(true);
      setSubmitting(submit);
      setSaveError(null);
      try {
        // H36: only local edits are sent, so untouched fields never need a lease or overwrite
        // another judge. Expired leases are reclaimed; an active owner still blocks.
        const pending: ReviewEdits = new Map(pendingRef.current);
        const patch = reviewPatch(pending);
        const unsent = submit ? unsentAnswers(panel, scores, serverRef.current) : {};
        const textFields = leasedFields(pending);
        for (const field of textFields) await api.acquireReviewFieldLease(entryId, field);
        const review = await api.saveReview(entryId, {
          ...patch,
          scores: { ...unsent, ...patch.scores },
          submit,
        });
        if (currentEntryRef.current !== entryId) return;
        edits.settle(pending, { ...serverRef.current, ...review });
        setStatus(review.status);
        reviewStampRef.current = review.updated_at ?? review.created_at ?? JSON.stringify(review);
        setConflict(null);
        setDropped(null);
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
    [
      api,
      edits,
      entryId,
      focusedField,
      online,
      panel,
      pendingRef,
      releaseField,
      scores,
      serverRef,
      t,
    ],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: H36 notes edits restart the debounce while already dirty.
  useEffect(() => {
    if (!dirty || saving || saveError || !online || !synced) return;
    if (!canJudge || conflict || firstTooLong) return;
    const timer = window.setTimeout(() => void save(false, false), AUTOSAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [canJudge, conflict, dirty, firstTooLong, online, save, saveError, saving, synced, notes]);

  // #1014: a failed save stays visible and pauses autosave until one succeeds.
  const atRisk = dirty && (saveError !== null || conflict !== null || !online);
  useEffect(() => {
    if (!onUnsavedEditsAtRisk) return;
    onUnsavedEditsAtRisk(atRisk);
    return () => onUnsavedEditsAtRisk(false);
  }, [atRisk, onUnsavedEditsAtRisk]);
  useUnsavedChangesGuard(canJudge && dirty);

  const canSave = canJudge && online && synced && !conflict && !saving && !loading;
  const retry = async () => {
    if ((await syncWithServer()) && pendingRef.current.size > 0) await save(false);
  };

  const syncState = collaborationState({ online, saving, conflict: conflict !== null, dirty });
  const saveMade = useSaveMade(saveError ? "error" : syncState);
  const syncLabel = {
    saving: t("saveStateSaving"),
    saved: t("saved"),
    offline: t("collaborationOffline"),
    conflict: t("collaborationConflict"),
    unsaved: t("unsavedChanges"),
  }[syncState];
  const unansweredId = useId();
  const showsUnanswered = requiredUnansweredCount > 0 && status !== "submitted";
  const lockedMessage = (field: string) => {
    if (ownedFields.has(field)) return null;
    const lease = leases.find((item) => item.field === field);
    if (!lease) return null;
    const name = `${lease.name ?? t("judgeFallback")} ${lease.surname ?? ""}`.trim();
    return t("reviewFieldEditingBy", { judge: name });
  };
  const textFieldReadOnly = (field: string) => canJudge && !ownedFields.has(field);

  const renderPanel = (floating: boolean, fill = false, column = false) => (
    <aside
      {...judgingAnchor(JUDGING_ANCHORS.review, entryId)}
      aria-label={t("scoring")}
      data-dialog-floating={floating ? "" : undefined}
      className={cn(
        floating
          ? [
              overlayVariants({ elevation: "modal" }),
              "fixed top-[5vh] bottom-[5vh] left-[calc(50%+12rem)] z-overlay w-[min(26rem,calc(50vw-12rem-1rem))] border border-border bg-popover",
            ]
          : fill
            ? "h-dvh"
            : column
              ? "h-full"
              : surfaceVariants({ padding: "none" }),
        !floating && "relative",
        "@container flex min-h-0 flex-col",
        !column && "overflow-hidden",
      )}
    >
      <header
        className={cn(
          "flex shrink-0 items-center gap-3 border-b",
          column ? "h-10 px-0" : "min-h-12 px-(--inset-surface) py-2",
        )}
      >
        <h2 className={cn("mr-auto truncate", column ? "type-subheading" : "type-section-title")}>
          {fill || past ? entryLabel(entry, t) : t("scoring")}
        </h2>
        {/* H36 */}
        <AvatarStack
          label={t("activeJudges")}
          people={sessions.map((session) => ({
            key: session.id,
            userId: session.judge_id,
            name: `${session.name ?? t("judgeFallback")} ${session.surname ?? ""}`.trim(),
            image: session.photoUrl,
          }))}
        />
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
          column ? "-mx-1 px-1 py-4" : ["p-(--inset-surface)", showsNotStarted ? "pb-44" : "pb-20"],
          (floating || fill || column) &&
            "relative min-h-0 flex-1 overflow-y-auto overscroll-contain",
        )}
      >
        {loading ? (
          <SkeletonRegion>
            <SkeletonForm fields={3} />
          </SkeletonRegion>
        ) : panel.length === 0 ? (
          <EmptyState inline art="list" title={t("noJudgingCriteria")} />
        ) : (
          <div className="space-y-(--space-within-section)">
            <div {...judgingAnchor(JUDGING_ANCHORS.criteria)} className="divide-border divide-y">
              {panel.map((question) => (
                <QuestionField
                  key={question.key}
                  error={
                    submitChecked && question.required && !answerHasValue(scores[question.key])
                      ? t(missingAnswerKey(question))
                      : undefined
                  }
                  question={question}
                  framed={false}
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
                    edits.edit(`scores.${question.key}`, value, isTextQuestion(question));
                    setExternalUpdate(null);
                  }}
                />
              ))}
            </div>
            <div className="space-y-2" {...judgingAnchor(JUDGING_ANCHORS.notes)}>
              <Label htmlFor="review-notes">{t("privateNotesLabel")}</Label>
              <Textarea
                id="review-notes"
                value={notes}
                readOnly={textFieldReadOnly("notes")}
                onFocus={() => void acquireField("notes")}
                onBlur={() => void releaseField("notes")}
                onChange={(event) => {
                  setNotes(event.target.value);
                  edits.edit("notes", event.target.value, true);
                }}
                disabled={!canJudge}
              />
              {lockedMessage("notes") && (
                <p role="status" className="text-muted-foreground text-sm">
                  {lockedMessage("notes")}
                </p>
              )}
            </div>
            {versions.length > 0 && (
              <Disclosure label={t("evaluationVersionHistory")} className="border-t pt-3">
                <ol className="space-y-2">
                  {[...versions].reverse().map((version) => (
                    <li key={version.id} className="text-muted-foreground text-sm">
                      <span className="text-foreground font-medium">
                        {`${version.name ?? t("judgeFallback")} ${version.surname ?? ""}`.trim()}
                      </span>{" "}
                      , {formatEventDate(version.created_at, language, "dateTime")},{" "}
                      {version.changed_fields.map(fieldLabel).join(", ")}
                    </li>
                  ))}
                </ol>
              </Disclosure>
            )}
          </div>
        )}
      </div>
      <footer
        className={cn(
          "flex flex-wrap items-center justify-end gap-x-3 gap-y-2 @max-[22rem]:gap-x-1 @max-sm:*:data-[slot=button]:px-3! @max-[22rem]:*:data-[slot=button]:px-2!",
          column
            ? "bg-background sticky bottom-0 border-t py-3"
            : "pointer-events-none absolute inset-x-0 bottom-0 px-4 pb-3 [&>*]:pointer-events-auto",
        )}
      >
        {/* Raised states live in the footer, which never moves the criteria above it (H72). */}
        <div
          className={cn(
            "bg-background rounded-control w-full space-y-2 empty:hidden",
            // #1868: on a phone the bar stays one button high until a notice needs an answer. The
            // companion window is as narrow, but has no other Start button.
            !standalone && "max-sm:has-[>[data-quiet]:only-child]:hidden",
          )}
        >
          {showsNotStarted && (
            <NotStartedNotice
              entry={entry}
              // A team called back comes in with its evaluation already filled in (H33).
              answered={
                status !== "submitted" &&
                (notes.trim() !== "" ||
                  panel.some((question) => answerHasValue(scores[question.key])))
              }
              preparationSeconds={preparationSeconds}
              starting={starting}
              onStart={onStart}
            />
          )}
          {teamInRoom && onClose && <OtherTeamInRoomNotice entry={teamInRoom} onOpen={onClose} />}
          {saveError && (
            <ContextualError
              message={saveError}
              // #1014: also for a refused save, because autosave stays paused until one succeeds.
              error={null}
              onRetry={(dirty || !synced) && canJudge && online ? retry : undefined}
            />
          )}
          {syncState === "offline" && (
            <Alert variant="warning" role="status">
              {t(kept ? "offlineEvaluationKept" : "offlineEvaluationPending")}
            </Alert>
          )}
          {conflict && syncState === "conflict" && (
            <ReviewConflictAlert
              conflict={conflict}
              onDiscard={() => {
                edits.discard();
                void loadRemote();
              }}
              onKeep={() => void save(false)}
            />
          )}
          {dropped && <DroppedAnswersAlert answers={dropped} onDismiss={() => setDropped(null)} />}
          {externalUpdate && !conflict && (
            <p role="status" className="text-muted-foreground text-sm">
              {t("criterionUpdatedElsewhere", { fields: externalUpdate })}
            </p>
          )}
        </div>
        {/* H36 */}
        <span
          role="status"
          aria-live="polite"
          className="text-muted-foreground mr-auto inline-flex items-center gap-(--space-related) text-sm"
        >
          {syncState === "offline" && <WifiSlashIcon aria-hidden="true" className="size-4" />}
          {/* #1868: a narrow bar has room for the buttons only, so its texts are read, not drawn. */}
          {(syncState !== "saved" || saveMade) && (
            <span className={showsUnanswered ? "@max-3xl:sr-only" : "@max-lg:sr-only"}>
              {syncLabel}
            </span>
          )}
          {status === "submitted" && <ReviewStatusBadge status="submitted" />}
        </span>
        {showsUnanswered && (
          <span id={unansweredId} className="text-muted-foreground text-sm @max-xl:sr-only">
            {requiredUnansweredCount === 1
              ? t("requiredFieldUnansweredOne", { count: requiredUnansweredCount })
              : t("requiredFieldUnansweredOther", { count: requiredUnansweredCount })}
          </span>
        )}
        <Button
          {...judgingAnchor(JUDGING_ANCHORS.saveDraft, entryId)}
          variant="outline"
          disabled={!canSave}
          onClick={() => (firstTooLong ? focusQuestion(firstTooLong) : void save(false))}
          loading={saving && !submitting}
        >
          {status === "submitted" ? t("saveCorrection") : t("saveDraft")}
        </Button>
        {status !== "submitted" && (
          <Button
            {...judgingAnchor(JUDGING_ANCHORS.submitReview, entryId)}
            aria-describedby={showsUnanswered ? unansweredId : undefined}
            disabled={!canSave}
            variant={notStarted ? "outline" : "default"}
            onClick={() => {
              if (requiredUnansweredCount > 0) {
                setSubmitChecked(true);
                focusQuestion(missing.find((question) => question.required));
              } else if (firstTooLong) focusQuestion(firstTooLong);
              else if (missing.length > 0 || notStarted) setConfirmingSubmit(true);
              else void save(true);
            }}
            loading={saving && submitting}
          >
            <CheckCircleIcon aria-hidden="true" className="size-4 @max-sm:hidden" />
            {t("submitReview")}
          </Button>
        )}
      </footer>
      <AlertModal
        open={confirmingSubmit}
        onOpenChange={setConfirmingSubmit}
        title={t(missing.length > 0 ? "submitIncompleteReviewQuestion" : "submitReviewQuestion")}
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
