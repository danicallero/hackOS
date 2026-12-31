"use client";

// H36

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS } from "@hackos/shared/events";
import {
  answered,
  missingAnswers,
  sheetComplete,
  weightedTotal,
} from "@hackos/shared/judging-scores";
import type { Question } from "@hackos/shared/questions";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { AvatarStack } from "@/components/common/avatar-stack";
import { ContextualError } from "@/components/common/contextual-error";
import { SkeletonForm, SkeletonRegion } from "@/components/common/skeletons";
import { Alert } from "@/components/ui/alert";
import { Hint } from "@/components/ui/hint";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import type { Challenge } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { collaborationState } from "@/lib/judging-workspace";
import { type Answers, answerProblems, normalizeAnswers } from "@/lib/question-answers";
import type { AttemptReview, JudgingSession, QueueEntry } from "@/lib/queue";
import { type ReviewEdit, reviewPatch } from "@/lib/review-draft";
import { toast } from "@/lib/toast";
import { useEventSource } from "@/lib/use-event-source";
import { cn } from "@/lib/utils";
import { EvaluationSheet, PeerEvaluations, PrivateNotes, WatchedSheet } from "./evaluation-sheet";
import { EMPTY_PANEL, entryLabel, judgeName } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { useJudgingSource } from "./judging-source";
import { DroppedAnswersAlert, ReviewConflictAlert } from "./review-conflict-alert";
import { NotStartedNotice } from "./review-notices";
import { saveReviewEdits } from "./save-review-edits";
import { SheetProgress } from "./sheet-status";
import { useReviewEdits } from "./use-review-edits";

const AUTOSAVE_DEBOUNCE_MS = 800;

/** H36: everything saves as it is typed, and nothing here ends the team's turn. */
export function ReviewForm({
  entry,
  challenge,
  panel: roomPanel,
  roomId,
  scorerId = null,
  canJudge,
  preparationSeconds = null,
  starting = false,
  onStart,
  layout,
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
  /** Who scores for the room, where one judge does. */
  scorerId?: number | null;
  canJudge: boolean;
  preparationSeconds?: number | null;
  starting?: boolean;
  onStart?: () => void;
  /** Where the desk puts each part. Without it the form is alone in its own window. */
  layout?: (parts: {
    status: React.ReactNode;
    form: React.ReactNode;
    notes: React.ReactNode;
  }) => React.ReactNode;
  /** #1014 */
  onUnsavedEditsAtRisk?: (atRisk: boolean) => void;
}) {
  const { t } = useLocale();
  const standalone = layout === undefined;
  const { api, demo, reviewScope } = useJudgingSource();
  const entryId = entry.id;
  const panel = roomPanel ?? challenge?.judging_panel_criteria ?? EMPTY_PANEL;
  const [review, setReview] = useState<AttemptReview | null>(null);
  const [scores, setScores] = useState<Answers>({});
  const [notes, setNotes] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [sessions, setSessions] = useState<JudgingSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [takingOver, setTakingOver] = useState(false);
  const {
    actions: edits,
    dirty,
    kept,
    pendingRef,
  } = useReviewEdits(entryId, entryLabel(entry, t), { stored: !demo && canJudge });
  // Restarts the autosave wait on every keystroke.
  const [editCount, setEditCount] = useState(0);
  // False until the server's version is read, and again whenever the connection is lost: pending
  // edits are saved only over a version they were compared with.
  const [synced, setSynced] = useState(false);
  const savingRef = useRef(false);
  // A read that a save overtook is older than what the form already holds.
  const writesRef = useRef(0);
  // Async results for any other entry are dropped (#1014).
  const currentEntryRef = useRef<number | undefined>(undefined);
  const [conflict, setConflict] = useState(false);
  const [dropped, setDropped] = useState<ReviewEdit[] | null>(null);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [saveError, setSaveError] = useState<string | null>(null);

  const watching = review?.scoring === "room_scorer" && !review.editable;
  const missing = missingAnswers(panel, scores);
  const problems = answerProblems(panel, scores);
  const complete = sheetComplete(panel, { scores, notes });
  const total = weightedTotal(panel, scores);
  const notStarted = entry.status === "in_room";
  const showsNotStarted = notStarted && canJudge && onStart !== undefined && !loading;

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

  /** False when the judge has to choose between two versions first. */
  const loadRemote = useCallback(async (): Promise<boolean> => {
    const writes = writesRef.current;
    const [next, activeSessions] = await Promise.all([
      api.getReview(entryId),
      api.getSessions(entryId),
    ]);
    if (currentEntryRef.current !== entryId) return false;
    setSynced(true);
    setSessions(activeSessions);
    if (writesRef.current !== writes) return true;
    const refused = next.editable ? [] : edits.forgetEvaluation();
    const restored = edits.restore(next, panel);
    const patch = reviewPatch(restored.edits);
    setReview(next);
    setScores(normalizeAnswers(panel, { ...next.scores, ...(patch.scores as object) }));
    setNotes(String(patch.notes ?? next.notes ?? ""));
    setPrivateNotes(String(patch.privateNotes ?? next.private_notes ?? ""));
    setConflict(restored.conflict);
    const lost = [...refused, ...restored.dropped];
    if (lost.length > 0) setDropped(lost);
    return !restored.conflict;
  }, [api, edits, entryId, panel]);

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
    setReview(null);
    setSynced(false);
    setConflict(false);
    setDropped(null);
    setEditCount(0);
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
        canJudge && left.size > 0
          ? saveReviewEdits(api, entryId, left).catch(() => sayNotSaved())
          : Promise.resolve();
      if (canJudge) void flushed.then(() => api.closeSession(entryId)).catch(() => undefined);
    };
  }, [api, edits, entryId, canJudge, roomId]);

  const syncWithServer = useCallback(async (): Promise<boolean> => {
    try {
      const agreed = await loadRemote();
      if (currentEntryRef.current !== entryId) return false;
      setSaveError(null);
      return agreed;
    } catch (err) {
      if (currentEntryRef.current === entryId)
        setSaveError(apiErrorText(err, t, t("couldNotLoadReview")));
      return false;
    }
  }, [entryId, loadRemote, t]);

  useEventSource(entryId ? reviewScope(entryId) : "", {
    events: [EVENTS.QUEUE_REVIEW_CHANGED],
    onEvent: () => void syncWithServer(),
  });

  const syncAgain = useEffectEvent(() => void syncWithServer());
  useEffect(() => {
    if (online && !synced && !loading && !saveError) syncAgain();
  }, [loading, online, saveError, synced]);

  const shownScorer = useRef(scorerId);
  useEffect(() => {
    if (shownScorer.current === scorerId) return;
    shownScorer.current = scorerId;
    syncAgain();
  }, [scorerId]);

  const save = useCallback(async () => {
    if (!entryId || !online || savingRef.current) return;
    savingRef.current = true;
    writesRef.current += 1;
    setSaving(true);
    setSaveError(null);
    try {
      const pending = new Map(pendingRef.current);
      const saved = await api.saveReview(entryId, reviewPatch(pending));
      if (currentEntryRef.current !== entryId) return;
      edits.settle(pending, saved);
      setReview(saved);
      setConflict(false);
    } catch (err) {
      if (currentEntryRef.current !== entryId) return;
      // Someone took over: reading it again turns the form into the scorer's.
      if (apiErrorReason(err) === ERROR_REASONS.NOT_THE_SCORER) setSynced(false);
      else setSaveError(apiErrorText(err, t, t("couldNotSaveReview")));
    } finally {
      savingRef.current = false;
      writesRef.current += 1;
      setSaving(false);
    }
  }, [api, edits, entryId, online, pendingRef, t]);

  const canSave = canJudge && dirty && online && synced && !conflict && !saving && !saveError;
  const hasProblems = problems.size > 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: H36 every edit restarts the debounce while already dirty.
  useEffect(() => {
    if (!canSave || hasProblems) return;
    const timer = window.setTimeout(() => void save(), AUTOSAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [canSave, hasProblems, save, editCount]);

  // #1014: a failed save stays visible and pauses autosave until one succeeds.
  const atRisk = dirty && (saveError !== null || conflict || hasProblems || !online);
  useEffect(() => {
    if (!onUnsavedEditsAtRisk) return;
    onUnsavedEditsAtRisk(atRisk);
    return () => onUnsavedEditsAtRisk(false);
  }, [atRisk, onUnsavedEditsAtRisk]);
  useUnsavedChangesGuard(canJudge && dirty);

  const retry = async () => {
    if ((await syncWithServer()) && pendingRef.current.size > 0) await save();
  };

  const takeOver = async () => {
    if (roomId === null) return;
    setTakingOver(true);
    try {
      await api.takeOverScoring(roomId);
      await loadRemote();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveReview")), { compactTitle: t("judging") });
    } finally {
      setTakingOver(false);
    }
  };

  const edit = (field: string, value: unknown, text: boolean) => {
    edits.edit(field, value, text);
    setEditCount((count) => count + 1);
  };

  const syncState = collaborationState({ online, saving, conflict, dirty });
  const syncLabel = {
    saving: t("saveStateSaving"),
    saved: t("saved"),
    offline: t("collaborationOffline"),
    conflict: t("collaborationConflict"),
    unsaved: t("unsavedChanges"),
  }[syncState];

  const untouched = !answered(notes) && panel.every((question) => !answered(scores[question.key]));
  const progress = review && !watching && (
    <SheetProgress untouched={untouched} left={missing.length} complete={complete} total={total} />
  );
  const unsafe = saveError !== null || syncState === "offline" || syncState === "conflict";
  const saveLabel = saveError
    ? t("notSaved")
    : syncState !== "saved" || !untouched || answered(privateNotes)
      ? syncLabel
      : undefined;

  const judges = sessions.length > 1 && (
    <AvatarStack
      label={t("activeJudges")}
      people={sessions.map((session) => ({
        key: session.id,
        userId: session.judge_id,
        name: judgeName(session, t),
        image: session.photoUrl,
      }))}
    />
  );
  const status = (
    <div className="flex min-w-0 items-center gap-3">
      {progress}
      {judges}
    </div>
  );
  const privateNotesField = review && (
    <PrivateNotes
      value={privateNotes}
      disabled={!canJudge}
      onChange={(value) => {
        setPrivateNotes(value);
        edit("privateNotes", value, true);
      }}
    />
  );
  const finished = entry.status === "completed";
  const sheet =
    loading || !review ? (
      loading && (
        <SkeletonRegion>
          <SkeletonForm fields={3} />
        </SkeletonRegion>
      )
    ) : (
      <>
        {watching ? (
          <WatchedSheet
            questions={panel}
            review={review}
            onTakeOver={canJudge && roomId !== null ? takeOver : undefined}
            takingOver={takingOver}
          />
        ) : (
          <EvaluationSheet
            questions={panel}
            scores={scores}
            notes={notes}
            problems={problems}
            missing={new Set(finished ? missing.map(({ key }) => key) : [])}
            disabled={!canJudge || !review.editable}
            onScore={(question, value) => {
              setScores((current) => ({ ...current, [question.key]: value }));
              edit(
                `scores.${question.key}`,
                value,
                question.kind === "short_text" || question.kind === "long_text",
              );
            }}
            keys={!standalone}
            onNotes={(value) => {
              setNotes(value);
              edit("notes", value, true);
            }}
          />
        )}
        <PeerEvaluations
          peers={review.peers}
          questions={panel}
          ownComplete={review.status === "submitted"}
        />
      </>
    );
  /** Raised states come after the criteria, which never move (H72). */
  const notices = (
    <div className="space-y-2 pt-2 empty:hidden">
      {finished && !complete && !watching && <Hint>{t("judgingFinishLater")}</Hint>}
      {saveLabel && !saveError && (
        <p
          role="status"
          aria-live="polite"
          className={cn("text-sm", unsafe ? "text-warning font-medium" : "text-muted-foreground")}
        >
          {saveLabel}
        </p>
      )}
      {standalone && showsNotStarted && (
        <NotStartedNotice
          entry={entry}
          // A team called back comes in with its evaluation already filled in (H33).
          answered={
            editCount > 0 ||
            (review?.status !== "submitted" &&
              (answered(notes) || panel.some((question) => answered(scores[question.key]))))
          }
          preparationSeconds={preparationSeconds}
          starting={starting}
          onStart={onStart}
        />
      )}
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
          problem="changed"
          onDiscard={() => {
            edits.discard();
            void syncWithServer();
          }}
          onKeep={() => void save()}
        />
      )}
      {dropped && <DroppedAnswersAlert answers={dropped} onDismiss={() => setDropped(null)} />}
    </div>
  );
  const form = (
    <section
      {...judgingAnchor(JUDGING_ANCHORS.review, entryId)}
      aria-label={t("scoring")}
      className="@container flex grow flex-col pb-4"
    >
      {sheet}
      {!standalone && notices}
    </section>
  );
  if (layout) return layout({ status, form, notes: privateNotesField });
  return (
    <div className="flex frame-window flex-col overflow-hidden">
      <header className="flex min-h-12 shrink-0 items-center justify-end gap-3 border-b px-(--inset-surface) py-2">
        <h2 className="type-section-title mr-auto truncate">{entryLabel(entry, t)}</h2>
        {status}
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-(--space-within-section) overflow-y-auto overscroll-contain p-(--inset-surface)">
        {form}
        {privateNotesField && (
          <div className="flex min-h-56 shrink-0 flex-col gap-2">
            <h3 className="type-label">{t("privateNotesLabel")}</h3>
            {privateNotesField}
          </div>
        )}
      </div>
      <footer className="bg-background border-t px-(--inset-surface) pb-3">{notices}</footer>
    </div>
  );
}
