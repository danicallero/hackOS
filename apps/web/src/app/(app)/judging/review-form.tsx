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
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { WifiSlashIcon } from "@phosphor-icons/react/dist/csr/WifiSlash";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { AvatarStack } from "@/components/common/avatar-stack";
import { ContextualError } from "@/components/common/contextual-error";
import { SkeletonForm, SkeletonRegion } from "@/components/common/skeletons";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useSaveMade } from "@/hooks/use-save-made";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import type { Challenge } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { collaborationState } from "@/lib/judging-workspace";
import {
  type Answers,
  answerProblems,
  focusQuestion,
  normalizeAnswers,
} from "@/lib/question-answers";
import type { AttemptReview, JudgingSession, QueueEntry } from "@/lib/queue";
import { type ReviewEdit, reviewPatch } from "@/lib/review-draft";
import { toast } from "@/lib/toast";
import { useEventSource } from "@/lib/use-event-source";
import { cn } from "@/lib/utils";
import { EvaluationSheet, PeerEvaluations, WatchedSheet } from "./evaluation-sheet";
import { EMPTY_PANEL, entryLabel, judgeName } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { useJudgingSource } from "./judging-source";
import { DroppedAnswersAlert, ReviewConflictAlert } from "./review-conflict-alert";
import { NotStartedNotice, OtherTeamInRoomNotice } from "./review-notices";
import { saveReviewEdits } from "./save-review-edits";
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
  /** Who scores for the room, where one judge does. */
  scorerId?: number | null;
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
  const { t } = useLocale();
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
  const saveMade = useSaveMade(saveError ? "error" : syncState);
  const syncLabel = {
    saving: t("saveStateSaving"),
    saved: t("saved"),
    offline: t("collaborationOffline"),
    conflict: t("collaborationConflict"),
    unsaved: t("unsavedChanges"),
  }[syncState];

  return (
    <aside
      {...judgingAnchor(JUDGING_ANCHORS.review, entryId)}
      aria-label={t("scoring")}
      className={cn(
        "@container relative flex min-h-0 flex-col",
        standalone ? "h-dvh overflow-hidden" : "h-full",
      )}
    >
      <header
        className={cn(
          "flex shrink-0 items-center gap-3 border-b",
          standalone ? "min-h-12 px-(--inset-surface) py-2" : "h-10",
        )}
      >
        <h2
          className={cn("mr-auto truncate", standalone ? "type-section-title" : "type-subheading")}
        >
          {standalone || past ? entryLabel(entry, t) : t("scoring")}
        </h2>
        <AvatarStack
          label={t("activeJudges")}
          people={sessions.map((session) => ({
            key: session.id,
            userId: session.judge_id,
            name: judgeName(session, t),
            image: session.photoUrl,
          }))}
        />
        {!standalone && onClose && (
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
          "relative min-h-0 flex-1 overflow-y-auto overscroll-contain",
          standalone ? "p-(--inset-surface)" : "-mx-1 px-1 py-4",
        )}
      >
        {loading || !review ? (
          loading && (
            <SkeletonRegion>
              <SkeletonForm fields={3} />
            </SkeletonRegion>
          )
        ) : (
          <div className="space-y-(--space-within-section)">
            {watching ? (
              <WatchedSheet
                questions={panel}
                review={review}
                privateNotes={privateNotes}
                onPrivateNotes={(value) => {
                  setPrivateNotes(value);
                  edit("privateNotes", value, true);
                }}
                onTakeOver={canJudge && roomId !== null ? takeOver : undefined}
                takingOver={takingOver}
              />
            ) : (
              <EvaluationSheet
                questions={panel}
                scores={scores}
                notes={notes}
                problems={problems}
                disabled={!canJudge || !review.editable}
                onScore={(question, value) => {
                  setScores((current) => ({ ...current, [question.key]: value }));
                  edit(
                    `scores.${question.key}`,
                    value,
                    question.kind === "short_text" || question.kind === "long_text",
                  );
                }}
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
          </div>
        )}
      </div>
      <footer
        className={cn(
          "bg-background sticky bottom-0 flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 border-t py-3",
          standalone && "px-(--inset-surface)",
        )}
      >
        {/* Raised states live in the footer, which never moves the criteria above it (H72). */}
        <div
          className={cn(
            "w-full space-y-2 empty:hidden",
            // #1868: on a phone the bar stays one line high until a notice needs an answer. The
            // companion window is as narrow, but has no other Start button.
            !standalone && "max-sm:has-[>[data-quiet]:only-child]:hidden",
          )}
        >
          {showsNotStarted && (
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
        <span
          role="status"
          aria-live="polite"
          className="text-muted-foreground mr-auto inline-flex items-center gap-(--space-related) text-sm"
        >
          {syncState === "offline" && <WifiSlashIcon aria-hidden="true" className="size-4" />}
          {(syncState !== "saved" || saveMade) && syncLabel}
        </span>
        {review && !watching && missing.length > 0 && (
          <Button variant="link" onClick={() => focusQuestion(missing[0])}>
            {t(missing.length === 1 ? "answersLeftOne" : "answersLeftOther", {
              count: missing.length,
            })}
          </Button>
        )}
        {review && complete && (
          <span className="inline-flex items-center gap-(--space-related) text-sm">
            <CheckIcon aria-hidden="true" className="text-success size-4" />
            {t("evaluationComplete")}
          </span>
        )}
        {total !== null && (
          <span className="type-section-title tabular-nums">{t("totalOutOf100", { total })}</span>
        )}
      </footer>
    </aside>
  );
}
