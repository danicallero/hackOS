"use client";

// Queue and judging panel (H29-H40). The layout follows the older judging
// panel's room header + left queue + right presentation/review structure, but
// uses this app's shared API wrappers, cards, tabs and form controls.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS } from "@hackos/shared/events";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PageState } from "@/components/common/page-state";
import { PageTitle } from "@/components/common/page-title";
import { Spinner } from "@/components/common/spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { confirmDiscardUnsavedChanges } from "@/hooks/use-unsaved-changes-guard";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { Challenge } from "@/lib/challenges";
import { useCompanionWindowPreference } from "@/lib/companion-window";
import { type Translate, useLocale } from "@/lib/i18n";
import { workspaceAccess } from "@/lib/judging-workspace";
import type {
  ChallengeProgress,
  QueueEntry,
  QueueSearchResult,
  Room,
  RoomPace,
  RoomView,
} from "@/lib/queue";
import { invalidateServerState } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

import { queueErrorToastContent } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { useJudgingSource } from "./judging-source";
import { JudgingTopBar } from "./judging-top-bar";
import { PresentationPanel } from "./presentation-panel";
import { QueuePanel } from "./queue-panel";
import { ReviewForm } from "./review-form";
import { useExpandedTransition, useFocusPreference, useReviewWindow } from "./use-judging-layout";

function showQueueError(t: Translate, err: unknown, fallbackTitle: string) {
  const copy = queueErrorToastContent(
    err,
    t,
    fallbackTitle,
    t("couldNotCallTeam"),
    t("teamCallBlockedDescription"),
  );
  toast.error(copy.description ?? copy.title, {
    compactTitle: t("judging"),
    ...(copy.isBusyTeam ? { autopilot: { expand: 0, collapse: 0 } } : {}),
  });
  return copy.message;
}

export function JudgingWorkspace({ banner }: { banner?: React.ReactNode }) {
  const { can, me } = useSessionContext();
  const { t } = useLocale();
  const source = useJudgingSource();
  const { api, cacheScope, demo } = source;
  const access = workspaceAccess({
    operate: can(CAPABILITIES.QUEUE_OPERATE),
    judge: can(CAPABILITIES.JUDGE_PANEL),
    admin: can(CAPABILITIES.QUEUE_ADMIN),
    exportData: can(CAPABILITIES.JUDGING_EXPORT),
    isEnterpriseJudge: me?.isEnterpriseJudge ?? false,
  });
  const { canOperate, canAdmin, canPause } = access;
  // The demo's page decides who enters it.
  const canUse = access.canUse || demo;
  // Anyone who reaches the demo can evaluate in it; there is nothing to export.
  const canJudge = access.canJudge || demo;
  const canExport = access.canExport && !demo;

  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState<{ message: string; retryable: boolean } | null>(
    null,
  );
  // The API answers 403 to a judge no room or challenge is linked to yet (H36).
  const [unassigned, setUnassigned] = useState(false);
  const [roomId, setRoomId] = useState<number | null>(null);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<QueueSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedReviewEntry, setSelectedReviewEntry] = useState<QueueEntry | null>(null);
  // #1014: the review form saves pending edits when it leaves an entry; it
  // only reports edits it cannot save (failed save, conflict, offline), and
  // switching away from those asks first.
  const [reviewEditsAtRisk, setReviewEditsAtRisk] = useState(false);
  const { focusMode, changeFocusMode } = useFocusPreference(!demo);
  const selectReviewEntry = async (entry: QueueEntry | null) => {
    if (!(await confirmDiscardUnsavedChanges(reviewEditsAtRisk))) return false;
    setSelectedReviewEntry(entry);
    return true;
  };
  const [actionError, setActionError] = useState<string | null>(null);

  const activeRoomId = rooms.find((room) => room.id === roomId)?.id ?? rooms[0]?.id ?? null;

  const roomView = useLiveQuery<RoomView>(
    (signal) =>
      activeRoomId ? api.getRoomView(activeRoomId, signal) : Promise.resolve(null as never),
    source.queueScope,
    // Pump top-ups (e.g. after resume) call teams with QUEUE_TEAM_CALLED only.
    [
      EVENTS.QUEUE_ENTRY_CHANGED,
      EVENTS.QUEUE_ROOM_CHANGED,
      EVENTS.QUEUE_NOTIFY_ENTER,
      EVENTS.QUEUE_TEAM_CALLED,
    ],
    {
      enabled: canUse && activeRoomId != null,
      queryKey: [activeRoomId],
      resourceKey: [cacheScope, "room-view", activeRoomId],
      identityKey: me?.id ?? null,
    },
  );

  // The room judges a single challenge (read-only label in the panel); fall
  // back to whatever a live entry reports so a freshly seeded room still works.
  const effectiveChallengeId =
    roomView.data?.active?.challenge_id ??
    roomView.data?.challenge?.id ??
    roomView.data?.called[0]?.challenge_id ??
    roomView.data?.next[0]?.challenge_id ??
    challenges[0]?.id ??
    null;

  const pace = useLiveQuery<RoomPace>(
    (signal) =>
      activeRoomId
        ? api.getRoomPace(activeRoomId, signal, effectiveChallengeId)
        : Promise.resolve(null as never),
    source.queueScope,
    [EVENTS.QUEUE_ENTRY_CHANGED, EVENTS.QUEUE_ROOM_CHANGED, EVENTS.QUEUE_TEAM_CALLED],
    {
      enabled: canUse && activeRoomId != null,
      queryKey: [activeRoomId, effectiveChallengeId],
      resourceKey: [cacheScope, "room-pace", activeRoomId],
      identityKey: me?.id ?? null,
    },
  );

  const progress = useLiveQuery<ChallengeProgress>(
    (signal) =>
      effectiveChallengeId
        ? api.getChallengeProgress(effectiveChallengeId, signal)
        : Promise.resolve(null as never),
    source.queueScope,
    [EVENTS.QUEUE_ENTRY_CHANGED, EVENTS.QUEUE_ROOM_CHANGED],
    {
      enabled: canUse && effectiveChallengeId != null,
      queryKey: [effectiveChallengeId],
      resourceKey: [cacheScope, "challenge-progress", effectiveChallengeId],
      identityKey: me?.id ?? null,
    },
  );

  const activeChallenge = useMemo(
    () => challenges.find((c) => c.id === effectiveChallengeId) ?? null,
    [challenges, effectiveChallengeId],
  );

  const loadRooms = useCallback(async () => {
    if (!canUse) {
      setRoomsLoading(false);
      return;
    }
    setRoomsLoading(true);
    setRoomsError(null);
    setUnassigned(false);
    try {
      const [roomRows, challengeRows] = await Promise.all([api.listRooms(), api.listChallenges()]);
      setRooms(roomRows);
      setChallenges(challengeRows);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setUnassigned(true);
        return;
      }
      setRoomsError({
        message: apiErrorText(err, t, t("couldNotLoadQueueSetup")),
        retryable: !(err instanceof ApiError) || err.status === 429 || err.status >= 500,
      });
    } finally {
      setRoomsLoading(false);
    }
  }, [api, canUse, t]);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  // After a queue action only the room board needs an immediate read; the
  // pace and progress reads follow the same QUEUE_ENTRY_CHANGED /
  // QUEUE_ROOM_CHANGED events the action just emitted, so refetching them here
  // too only doubled the requests (3 reads now + 3 more from the event).
  const refreshRoomView = useCallback(() => {
    if (activeRoomId) invalidateServerState([cacheScope, "room-view", activeRoomId]);
    roomView.refetch();
  }, [activeRoomId, cacheScope, roomView]);

  // A timing change affects the pace read model, which no queue event covers.
  const refreshLive = useCallback(() => {
    if (activeRoomId) {
      invalidateServerState([cacheScope, "room-view", activeRoomId]);
      invalidateServerState([cacheScope, "room-pace", activeRoomId]);
    }
    if (effectiveChallengeId)
      invalidateServerState([cacheScope, "challenge-progress", effectiveChallengeId]);
    roomView.refetch();
    pace.refetch();
    progress.refetch();
  }, [activeRoomId, cacheScope, effectiveChallengeId, roomView, pace, progress]);

  const onLocalChange = useEffectEvent(() => refreshLive());
  useEffect(() => source.subscribe?.(() => onLocalChange()), [source]);

  const mutate = useCallback(
    async (key: string, action: () => Promise<unknown>, success: string) => {
      setBusy(key);
      setActionError(null);
      try {
        await action();
        toast.success(success, { compactTitle: t("judging") });
        refreshRoomView();
      } catch (err) {
        showQueueError(t, err, t("queueActionFailed"));
      } finally {
        setBusy(null);
      }
    },
    [refreshRoomView, t],
  );

  // Used by the queue panel's per-entry manual status changes.
  const handleManualCall = useCallback(
    (entry: QueueEntry, targetStatus: "called" | "in_room") =>
      activeRoomId &&
      mutate(
        `manual-${entry.id}`,
        () =>
          api.entryAction(entry.id, "manual-call", {
            targetStatus,
            roomId: activeRoomId,
            reason: "Manual queue selection",
          }),
        targetStatus === "in_room" ? t("teamBroughtIn") : t("teamCalled"),
      ),
    [activeRoomId, api, mutate, t],
  );

  // H37 search-as-you-type: debounce the query and refresh results as the
  // operator types. An empty query clears the list.
  // biome-ignore lint/correctness/useExhaustiveDependencies: roomView.data changes after each SSE-backed room refresh and intentionally refreshes open search eligibility.
  useEffect(() => {
    const term = search.trim();
    if (!effectiveChallengeId || !term) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const handle = window.setTimeout(async () => {
      try {
        const hits = await api.searchTeams(effectiveChallengeId, term);
        if (!cancelled) setSearchResults(hits);
      } catch (err) {
        if (!cancelled) {
          showQueueError(t, err, t("searchFailed"));
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [api, effectiveChallengeId, roomView.data, search, t]);

  const reviewTarget = selectedReviewEntry ?? roomView.data?.active ?? null;
  const reviewTargetId = reviewTarget?.id ?? null;
  const reviewable =
    canJudge &&
    activeRoomId != null &&
    reviewTarget != null &&
    (reviewTarget.status === "in_room" ||
      reviewTarget.status === "presenting" ||
      selectedReviewEntry != null);

  const { windowOnLinks, changeWindowOnLinks } = useCompanionWindowPreference();
  const { windowOpen, moveReviewToWindow } = useReviewWindow(
    reviewable,
    reviewTargetId,
    activeRoomId,
    t,
    // The companion window is another document: it cannot see a simulation.
    windowOnLinks && !demo,
  );

  // View project is a standing preference: the layout appears whenever a team
  // is in the room (or a past evaluation is open) and gives way to the queue when
  // nobody is, then comes back with the next team.
  const focusing = focusMode && canJudge && reviewTarget != null && !windowOpen;
  const lastReviewEntryRef = useRef<QueueEntry | null>(null);
  if (reviewTarget && !windowOpen) lastReviewEntryRef.current = reviewTarget;
  const formMounted = useExpandedTransition(focusing);

  if (!canUse) {
    return <AccessDenied ask={t("judgingAccessDeniedDesc")} />;
  }

  if (unassigned) {
    return (
      <PageState
        title={t("judgingNoRoomTitle")}
        description={t("judgingNoRoomDesc")}
        action={
          <Button asChild variant="outline">
            <Link href="/judging/demo">{t("judgingDemoTitle")}</Link>
          </Button>
        }
      />
    );
  }

  const view = roomView.data;
  const active = view?.active ?? null;
  const state = view?.state ?? null;
  const isPaused = state?.is_paused ?? view?.room.status === "paused";

  const progressData = progress.data;
  const isFinished =
    view != null &&
    progressData != null &&
    progressData.evaluated > 0 &&
    !active &&
    view.called.length + view.next.length === 0 &&
    progressData.waiting + progressData.called + progressData.inProgress === 0;
  // Beside the queue the project column already says it; stacked, it sits below the fold.
  const pausedInProject = !active && !isFinished;
  const resumeRoom = () =>
    activeRoomId && mutate("pause", () => api.resumeRoom(activeRoomId), t("roomResumed"));

  const reviewEntry = reviewTarget;
  const showForm = reviewEntry != null && !windowOpen;
  const closeReview = async () => {
    if (await confirmDiscardUnsavedChanges(reviewEditsAtRisk)) setSelectedReviewEntry(null);
  };
  const projectPanel = (
    <PresentationPanel
      entry={active}
      challenge={activeChallenge}
      waitingRoomCount={view?.called.length ?? 0}
      firstCalledEntry={view?.called[0] ?? null}
      isPaused={isPaused}
      isFinished={isFinished}
      canViewResults={!demo && (canAdmin || Boolean(me?.isSponsorRep))}
      canJudge={canJudge}
      canOperate={canOperate}
      canPause={canPause}
      busy={busy}
      preparationSeconds={pace.data?.configuredPreparationSeconds ?? null}
      presentationSeconds={pace.data?.configuredPresentationSeconds ?? null}
      detailsOpen={focusing}
      onExternalOpen={() => void moveReviewToWindow()}
      onResume={resumeRoom}
      onEntryAction={(entry, action, body, label) =>
        mutate(`${action}-${entry.id}`, () => api.entryAction(entry.id, action, body), label)
      }
    />
  );
  const renderForm = (entry: QueueEntry) => (
    <ReviewForm
      key={entry.id}
      entry={entry}
      challenge={activeChallenge}
      panel={view?.challenge?.judging_panel_criteria ?? null}
      roomId={activeRoomId}
      canJudge={
        canJudge &&
        (active?.status === "in_room" ||
          active?.status === "presenting" ||
          selectedReviewEntry != null)
      }
      onClose={selectedReviewEntry ? closeReview : undefined}
      onUnsavedEditsAtRisk={setReviewEditsAtRisk}
    />
  );
  const formEntry = reviewEntry ?? lastReviewEntryRef.current;

  return (
    // App-like layout: the room selector pins to the top, the queue panel stays
    // put on the left, and only the right column (project + scoring) scrolls.
    // At xl we fill the shell from the floating sidebar's 8px top inset to the
    // viewport bottom so the outer page never scrolls. Keep the explicit height
    // from shrinking inside the flex parent; otherwise the main's bottom padding
    // leaves a gap below the panels. The negative margin bridges the main's 2rem
    // page padding to that top inset.
    <div
      className="flex min-h-0 flex-col gap-5 xl:-mt-6 xl:h-[calc(100svh-1rem)] xl:shrink-0 xl:overflow-hidden"
      data-wide
      data-judging-page
    >
      {/* The fixed workspace has no room for a PageHeader; the destination still needs its h1
          (#1176). Below md it shows, beside the sidebar trigger, unless a banner is there. */}
      <PageTitle title={t(demo ? "judgingDemoTitle" : "judging")} />
      <h1
        className={cn(
          "type-page-title sr-only",
          !banner &&
            "max-md:not-sr-only max-md:flex max-md:min-h-(--control-height-compact) max-md:items-center max-md:pl-12 max-md:group-has-[[data-shell-notice]]/shell:min-h-(--line-height-page-title) max-md:group-has-[[data-shell-notice]]/shell:pl-0",
        )}
      >
        {t(demo ? "judgingDemoTitle" : "judging")}
      </h1>
      {banner}
      <JudgingTopBar
        rooms={rooms}
        activeRoomId={activeRoomId}
        roomsLoading={roomsLoading}
        onSelectRoom={async (id) => {
          if (await selectReviewEntry(null)) setRoomId(id);
        }}
        progress={progress.data}
        pace={pace.data}
        challengeId={effectiveChallengeId}
        judgingForm={
          view?.challenge
            ? {
                title: view.challenge.title,
                questions: view.challenge.judging_panel_criteria ?? [],
              }
            : null
        }
        onTimingSaved={refreshLive}
        canJudge={canJudge}
        canPause={canPause}
        canExport={canExport}
        focusMode={focusMode}
        onFocusModeChange={changeFocusMode}
        windowOnLinks={windowOnLinks}
        onWindowOnLinksChange={changeWindowOnLinks}
        isPaused={isPaused}
        busy={busy}
        onPause={() =>
          activeRoomId && mutate("pause", () => api.pauseRoom(activeRoomId), t("roomPaused"))
        }
        onResume={resumeRoom}
      />

      {activeRoomId !== null && view && isPaused && (
        <Alert variant="warning" role="status" className={cn(pausedInProject && "xl:hidden")}>
          <AlertDescription className="flex items-center justify-between gap-3">
            {t("roomIsPaused")}
            {canPause && (
              <Button
                {...judgingAnchor(JUDGING_ANCHORS.pauseRoom)}
                className="sm:hidden"
                disabled={busy != null}
                loading={busy === "pause"}
                onClick={resumeRoom}
              >
                <PlayIcon aria-hidden="true" className="size-4" />
                {t("resume")}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {actionError && (
        <Alert variant="destructive">
          <AlertDescription className="flex items-start justify-between gap-3">
            <span>{actionError}</span>
            <IconButton
              type="button"
              variant="ghost"
              size="icon-xs"
              label={t("dismiss")}
              onClick={() => setActionError(null)}
              className="shrink-0"
            >
              <XIcon aria-hidden="true" />
            </IconButton>
          </AlertDescription>
        </Alert>
      )}

      {roomsLoading || (activeRoomId !== null && roomView.loading && !roomsError) ? (
        <div className="flex min-h-90 flex-1 items-center justify-center">
          <Spinner />
        </div>
      ) : roomsError ? (
        <ContextualError
          message={roomsError.message}
          onRetry={roomsError.retryable ? () => void loadRooms() : undefined}
        />
      ) : activeRoomId === null ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState title={t("noJudgingRoomsAvailable")} />
        </div>
      ) : !view ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState title={t("noRoomSelected")} description={t("noRoomSelectedDesc")} />
        </div>
      ) : (
        // Two-column region fills the remaining height. Left column is a fixed
        // container whose internal queue list scrolls; right column is the scroll area.
        <div
          className={cn(
            "grid min-h-0 gap-y-5 xl:h-0 xl:flex-1 xl:gap-y-0",
            "xl:grid-cols-[var(--queue-col)_minmax(0,1fr)_var(--form-col)]",
            "xl:transition-[grid-template-columns] xl:duration-(--motion-base) xl:ease-(--ease-out) motion-reduce:transition-none",
          )}
          style={
            {
              "--queue-col": focusing ? "0px" : "380px",
              "--form-col": focusing ? "35rem" : "0px",
            } as React.CSSProperties
          }
        >
          <div
            className={cn(
              "min-w-0 xl:h-full xl:min-h-0 xl:overflow-hidden",
              focusing && "max-xl:hidden",
            )}
          >
            <div
              className={cn(
                "h-full xl:w-[360px] transition-opacity duration-(--motion-base) motion-reduce:transition-none",
                focusing && "pointer-events-none opacity-0",
              )}
            >
              <QueuePanel
                view={view}
                pace={pace.data}
                canOperate={canOperate}
                canJudge={canJudge}
                canAdmin={canAdmin}
                busy={busy}
                query={search}
                results={searchResults}
                searching={searching}
                searchDisabled={!effectiveChallengeId}
                onQuery={setSearch}
                onManualCall={handleManualCall}
                onEntryAction={(entry, action, body, label) =>
                  mutate(
                    `${action}-${entry.id}`,
                    () => api.entryAction(entry.id, action, body),
                    label,
                  )
                }
                onMoveToPosition={(entry, position) =>
                  mutate(
                    `move-position-${entry.id}`,
                    () =>
                      api.moveQueueEntryToPosition(
                        entry.id,
                        position,
                        "Judging panel: moved team to position",
                      ),
                    t("queueTeamMoved"),
                  )
                }
                onAddTop={(entry) =>
                  mutate(
                    `move-top-${entry.id}`,
                    () =>
                      api.entryAction(entry.id, "move-top", {
                        reason: "Search: moved to top of queue",
                      }),
                    t("teamMovedTop"),
                  )
                }
                onAddWaiting={(entry) =>
                  activeRoomId &&
                  mutate(
                    `add-waiting-${entry.id}`,
                    () =>
                      api.entryAction(entry.id, "manual-call", {
                        targetStatus: "called",
                        roomId: activeRoomId,
                        reason: "Search: to waiting room",
                      }),
                    t("teamAddedWaiting"),
                  )
                }
                onReEnter={(entry, position) =>
                  mutate(
                    `re-enter-${entry.id}-${position}`,
                    () =>
                      api.entryAction(entry.id, "re-enter", {
                        position,
                        reason: "Recovered from manual search",
                      }),
                    t("teamReentered"),
                  )
                }
                onOpenReview={selectReviewEntry}
              />
            </div>
          </div>

          {/* Project column: the project panel and the evaluation form each scroll
              inside their own container, so every project detail is reachable and
              every judging question can be answered. */}
          <div className="min-w-0 xl:h-full xl:min-h-0">
            {focusMode || !showForm || !formEntry ? (
              <div className="h-full min-h-0">{projectPanel}</div>
            ) : (
              <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] gap-5 xl:h-full xl:grid-rows-[auto_minmax(0,1fr)]">
                <div className="min-h-0 xl:max-h-[58vh]">{projectPanel}</div>
                <div className="min-h-96 xl:min-h-0">{renderForm(formEntry)}</div>
              </div>
            )}
          </div>

          {/* View project: the form slides in beside the project while a team is
              in the room and out again once nobody is. */}
          {focusMode && (
            <div className="min-w-0 xl:h-full xl:min-h-0 xl:overflow-hidden">
              {formMounted && formEntry && (
                <div
                  className={cn(
                    "transition-opacity duration-(--motion-base) max-xl:mt-5 xl:h-full xl:w-[35rem] xl:pl-5 motion-reduce:transition-none",
                    focusing ? "opacity-100" : "opacity-0",
                  )}
                >
                  <div className="min-h-96 xl:h-full xl:min-h-0">{renderForm(formEntry)}</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
