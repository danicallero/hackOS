"use client";

// H29-H40

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS } from "@hackos/shared/events";
import { LOST_MAP_VARIANT } from "@hackos/shared/mascot-art";
import { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PageHeader } from "@/components/common/page-header";
import { PageState } from "@/components/common/page-state";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { UnderlineNav } from "@/components/common/underline-nav";
import { useManualCall } from "@/components/common/use-manual-call";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { confirmDiscardUnsavedChanges } from "@/hooks/use-unsaved-changes-guard";
import type { Challenge } from "@/lib/challenges";
import { useCompanionWindowPreference } from "@/lib/companion-window";
import { type Translate, useLocale } from "@/lib/i18n";
import { workspaceAccess } from "@/lib/judging-workspace";
import type {
  ChallengeProgress,
  QueueEntry,
  QueueGroup,
  QueueSearchResult,
  Room,
  RoomPace,
  RoomView,
} from "@/lib/queue";
import { invalidateServerState } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { entryLabel, queueErrorToastContent } from "./helpers";
import { JudgingHeaderActions, JudgingLiveBar, JudgingRoomSelect } from "./judging-live-bar";
import { useJudgingSource } from "./judging-source";
import { IdleStage } from "./judging-stage";
import { PendingReviewDrafts } from "./pending-review-drafts";
import { PresentationPanel } from "./presentation-panel";
import { QueuePanel } from "./queue-panel";
import { ReviewForm } from "./review-form";
import { useFocusPreference, useFocusSidebar, useReviewWindow } from "./use-judging-layout";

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

export function JudgingWorkspace({ demoControls }: { demoControls?: React.ReactNode }) {
  const isMobile = useIsMobile();
  const { can, me } = useSessionContext();
  const { t } = useLocale();
  const source = useJudgingSource();
  const { api, cacheScope, demo } = source;
  const access = workspaceAccess({
    operate: can(CAPABILITIES.QUEUE_OPERATE),
    judge: can(CAPABILITIES.JUDGE_PANEL),
    admin: can(CAPABILITIES.QUEUE_ADMIN),
    exportData: can(CAPABILITIES.JUDGING_EXPORT),
    manageChallenges: can(CAPABILITIES.SPONSORS_MANAGE) || can(CAPABILITIES.CHALLENGES_MANAGE),
    isEnterpriseJudge: me?.isEnterpriseJudge ?? false,
  });
  const { canOperate, canAdmin, canPause } = access;
  // The demo's page decides who enters it.
  const canUse = access.canUse || demo;
  // Anyone who reaches the demo can evaluate in it; there is nothing to export.
  const canJudge = access.canJudge || demo;
  const canExport = access.canExport && !demo;
  const canListChallenges = access.canListChallenges || demo;

  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState<unknown>(null);
  const [roomId, setRoomId] = useState<number | null>(null);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<QueueSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedReviewEntry, setSelectedReviewEntry] = useState<QueueEntry | null>(null);
  // #1014: the review form saves on leaving an entry and reports only what it cannot
  // save, so only that asks before switching.
  const [reviewEditsAtRisk, setReviewEditsAtRisk] = useState(false);
  const { focusMode, changeFocusMode } = useFocusPreference(!demo);
  const selectReviewEntry = async (entry: QueueEntry | null) => {
    if (!(await confirmDiscardUnsavedChanges(reviewEditsAtRisk))) return false;
    setSelectedReviewEntry(entry);
    if (entry) setMobileTab("stage");
    return true;
  };
  const [actionError, setActionError] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<"stage" | "queue">("queue");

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
      EVENTS.QUEUE_REVIEW_CHANGED,
    ],
    {
      enabled: canUse && activeRoomId != null,
      queryKey: [activeRoomId],
      resourceKey: [cacheScope, "room-view", activeRoomId],
      identityKey: me?.id ?? null,
    },
  );

  // Falls back to a live entry's challenge so a freshly seeded room still works.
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

  const managesAllQueues = canAdmin || can(CAPABILITIES.SPONSORS_MANAGE);
  const isRep = Boolean(me?.isSponsorRep) && !managesAllQueues;
  // A representative may also judge for another company, whose rooms the API refuses them.
  const ownQueues = useLiveQuery<QueueGroup[]>(
    () => api.listQueueGroups(),
    source.queueScope,
    [EVENTS.QUEUE_ROOM_CHANGED],
    {
      enabled: canUse && isRep && !demo,
      resourceKey: [cacheScope, "own-queues"],
      identityKey: me?.id ?? null,
    },
  );
  const roomQueueId = roomView.data?.challenge?.queue_group_id ?? null;
  const canEditCapacity =
    roomQueueId !== null &&
    (managesAllQueues ||
      (isRep && (demo || Boolean(ownQueues.data?.some((queue) => queue.id === roomQueueId)))));

  const activeChallenge = useMemo(
    () => challenges.find((c) => c.id === effectiveChallengeId) ?? null,
    [challenges, effectiveChallengeId],
  );

  const activeId = roomView.data?.active?.id ?? null;
  useEffect(() => {
    if (activeId !== null) setMobileTab("stage");
  }, [activeId]);

  const loadRooms = useCallback(async () => {
    if (!canUse) {
      setRoomsLoading(false);
      return;
    }
    setRoomsLoading(true);
    setRoomsError(null);
    try {
      // A judge outside the challenge directory gets each room's challenge from its view.
      const [roomRows, challengeRows] = await Promise.all([
        api.listRooms(),
        canListChallenges ? api.listChallenges() : Promise.resolve([]),
      ]);
      setRooms(roomRows);
      setChallenges(challengeRows);
    } catch (err) {
      setRoomsError(err);
    } finally {
      setRoomsLoading(false);
    }
  }, [api, canUse, canListChallenges]);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  // Only the room view: pace and progress already refetch on the events this action
  // emits, and reading them here would double the requests.
  const refreshRoomView = useCallback(() => {
    if (activeRoomId) invalidateServerState([cacheScope, "room-view", activeRoomId]);
    void roomView.refetch();
  }, [activeRoomId, cacheScope, roomView]);

  // No queue event covers a timing change, which affects pace.
  const refreshLive = useCallback(() => {
    if (activeRoomId) {
      invalidateServerState([cacheScope, "room-view", activeRoomId]);
      invalidateServerState([cacheScope, "room-pace", activeRoomId]);
    }
    if (effectiveChallengeId)
      invalidateServerState([cacheScope, "challenge-progress", effectiveChallengeId]);
    void roomView.refetch();
    void pace.refetch();
    void progress.refetch();
  }, [activeRoomId, cacheScope, effectiveChallengeId, roomView, pace, progress]);

  const onLocalChange = useEffectEvent(() => refreshLive());
  useEffect(() => source.subscribe?.(() => onLocalChange()), [source]);

  const mutate = useCallback(
    async (key: string, action: () => Promise<unknown>, success: string, undo?: () => void) => {
      setBusy(key);
      setActionError(null);
      try {
        if ((await action()) === false) return;
        toast.success(success, { compactTitle: t("judging"), undo });
        refreshRoomView();
      } catch (err) {
        showQueueError(t, err, t("queueActionFailed"));
      } finally {
        setBusy(null);
      }
    },
    [refreshRoomView, t],
  );

  const manualCall = useManualCall(api.entryAction);
  const handleManualCall = (entry: QueueEntry, targetStatus: "called" | "in_room") =>
    activeRoomId &&
    mutate(
      `manual-${entry.id}`,
      () =>
        manualCall.call({
          entryId: entry.id,
          team: entryLabel(entry, t),
          targetStatus,
          roomId: activeRoomId,
          reason: "Manual queue selection",
        }),
      targetStatus === "in_room" ? t("teamBroughtIn") : t("teamCalled"),
    );

  // H37 search-as-you-type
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

  // H36: ending a presentation, by any judge, leaves the evaluation open until it is submitted or
  // closed, also when the next team comes in.
  const [followedId, setFollowedId] = useState<number | null>(null);
  const inRoom = roomView.data?.active ?? null;
  const unsubmitted =
    canJudge && followedId !== null && followedId !== inRoom?.id
      ? (roomView.data?.evaluated?.find(
          (entry) => entry.id === followedId && entry.review_status !== "submitted",
        ) ?? null)
      : null;
  const followed = unsubmitted ?? inRoom;
  if (roomView.data && (followed?.id ?? null) !== followedId) setFollowedId(followed?.id ?? null);

  // The team in the room is read live, even when its evaluation was opened from the list.
  const openedEntry = selectedReviewEntry?.id === inRoom?.id ? null : selectedReviewEntry;
  const reviewTarget = openedEntry ?? followed;
  const reviewTargetId = reviewTarget?.id ?? null;
  const isPastReview = reviewTarget != null && reviewTargetId !== inRoom?.id;
  const reviewable = canJudge && activeRoomId != null && reviewTarget != null;

  const { windowOnLinks, changeWindowOnLinks } = useCompanionWindowPreference();
  const { windowOpen, moveReviewToWindow } = useReviewWindow(
    reviewable,
    reviewTargetId,
    activeRoomId,
    t,
    // The companion window is another document: it cannot see a simulation.
    windowOnLinks && !demo,
  );

  // View project is a standing preference: it applies whenever a team is in the room. Without one
  // there is no project to show and the queue is what the judge needs next.
  const focusing = focusMode && canJudge && inRoom != null && !windowOpen;
  useFocusSidebar(focusing);

  if (!canUse) {
    return <AccessDenied ask={t("judgingAccessDeniedDesc")} />;
  }
  if (!roomsLoading && !roomsError && rooms.length === 0) {
    return (
      <PageState
        title={t(demo ? "judgingDemoTitle" : "judging")}
        description={t("noJudgingRoomsAvailable")}
        art="lost"
        artVariant={LOST_MAP_VARIANT}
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
  const resumeRoom = () =>
    activeRoomId && mutate("pause", () => api.resumeRoom(activeRoomId), t("roomResumed"));

  const showForm = reviewTarget != null && !windowOpen;
  const closeReview = async () => {
    if (!(await confirmDiscardUnsavedChanges(reviewEditsAtRisk))) return;
    if (openedEntry) setSelectedReviewEntry(null);
    else setFollowedId(active?.id ?? null);
  };
  const entryAction = (
    entry: QueueEntry,
    action: Parameters<typeof api.entryAction>[1],
    body: Record<string, unknown> | undefined,
    label: string,
  ) => mutate(`${action}-${entry.id}`, () => api.entryAction(entry.id, action, body), label);
  const moveToPosition = (entry: QueueEntry, position: number) =>
    mutate(
      `move-position-${entry.id}`,
      () =>
        api.moveQueueEntryToPosition(entry.id, position, "Judging panel: moved team to position"),
      t("queueTeamMoved"),
    );
  const projectPanel = active && (
    <PresentationPanel
      entry={active}
      challenge={activeChallenge}
      canJudge={canJudge}
      busy={busy}
      preparationSeconds={pace.data?.configuredPreparationSeconds ?? null}
      presentationMinutes={pace.data?.effectiveMinutesPerTeam ?? null}
      detailsOpen={focusing}
      onExternalOpen={() => void moveReviewToWindow()}
      onEntryAction={entryAction}
    />
  );
  const renderForm = (entry: QueueEntry) => (
    <ReviewForm
      key={entry.id}
      entry={entry}
      challenge={activeChallenge}
      panel={view?.challenge?.judging_panel_criteria ?? null}
      roomId={activeRoomId}
      canJudge={reviewable}
      onClose={isPastReview ? closeReview : undefined}
      past={isPastReview}
      teamInRoom={isPastReview ? active : null}
      preparationSeconds={pace.data?.configuredPreparationSeconds ?? null}
      starting={busy === `start-${entry.id}`}
      onStart={() => entryAction(entry, "start", undefined, t("presentationStarted"))}
      onUnsavedEditsAtRisk={setReviewEditsAtRisk}
    />
  );

  const queueCount = view?.next.length ?? 0;
  // One tree in every state: a team leaving or entering the room must not remount the form that a
  // judge is typing in.
  const stage = view && (
    <div
      className={cn(
        focusing
          ? "grid min-h-0 gap-x-(--column-gap) gap-y-(--space-within-section) xl:h-full xl:grid-cols-2"
          : active
            ? "space-y-(--space-within-section)"
            : "xl:h-full",
      )}
    >
      {active ? (
        <div
          key="project"
          className={cn(focusing && "relative min-h-0 xl:-mx-1 xl:overflow-y-auto xl:px-1")}
        >
          {projectPanel}
        </div>
      ) : (
        !showForm && (
          <IdleStage
            key="idle"
            isPaused={isPaused}
            isFinished={isFinished}
            canViewResults={!demo && (canAdmin || Boolean(me?.isSponsorRep))}
          />
        )
      )}
      {showForm && (
        <div
          key="form"
          className={cn("min-h-96", focusing ? "xl:min-h-0" : !active && "xl:h-full")}
        >
          {renderForm(reviewTarget)}
        </div>
      )}
    </div>
  );

  const headerActions = (only?: "menu" | "room") => (
    <JudgingHeaderActions
      only={only}
      hasRoom={activeRoomId !== null && view != null}
      isPaused={isPaused}
      canPause={canPause}
      canJudge={canJudge}
      canExport={canExport}
      challengeId={effectiveChallengeId}
      judgingForm={
        view?.challenge
          ? {
              title: view.challenge.title,
              questions: view.challenge.judging_panel_criteria ?? [],
            }
          : null
      }
      focusMode={focusMode}
      onFocusModeChange={changeFocusMode}
      windowOnLinks={windowOnLinks}
      onWindowOnLinksChange={changeWindowOnLinks}
      busy={busy}
      onPause={() =>
        activeRoomId && mutate("pause", () => api.pauseRoom(activeRoomId), t("roomPaused"))
      }
      onResume={resumeRoom}
    />
  );

  const roomSelect = (
    <JudgingRoomSelect
      rooms={rooms}
      activeRoomId={activeRoomId}
      roomsLoading={roomsLoading}
      onSelectRoom={async (id) => {
        if (await selectReviewEntry(null)) setRoomId(id);
      }}
    />
  );

  return (
    // At xl the stage and rail scroll on their own, never the outer page.
    <div className="flex min-h-0 flex-col gap-4 xl:flex-1" data-wide data-judging-page>
      <PageHeader
        title={t(demo ? "judgingDemoTitle" : "judging")}
        // Phones put the room under the title so a long name gets its own line.
        titleControl={isMobile ? undefined : roomSelect}
        nav={
          isMobile ? (
            <div className="flex min-w-0 items-center justify-between gap-2">
              {roomSelect}
              <div className="flex shrink-0 items-center gap-2">{headerActions("room")}</div>
            </div>
          ) : undefined
        }
        secondaryActions={headerActions(isMobile ? "menu" : undefined)}
      />
      {view && (
        <JudgingLiveBar
          trailing={demoControls}
          connected={roomView.connected}
          hasConnected={roomView.hasConnected}
          progress={progress.data}
          pace={pace.data}
          challengeId={effectiveChallengeId}
          onTimingSaved={refreshLive}
        />
      )}

      {/* The room says which evaluation is open, and that one saves its own. */}
      {canJudge && view && <PendingReviewDrafts openEntryId={reviewTargetId} />}

      {actionError && (
        <ContextualError message={actionError} onDismiss={() => setActionError(null)} />
      )}

      {roomsLoading || (activeRoomId !== null && roomView.loading && !roomsError) ? (
        <SkeletonRegion>
          <SkeletonRows rows={5} meta />
        </SkeletonRegion>
      ) : roomsError ? (
        <LoadFailure
          title={t("couldNotLoadQueueSetup")}
          error={roomsError}
          onRetry={() => loadRooms()}
        />
      ) : !view ? (
        <EmptyState inline art="queueGoToDoor" title={t("noRoomSelected")} />
      ) : (
        <Tabs
          value={mobileTab}
          onValueChange={(tab) => setMobileTab(tab as typeof mobileTab)}
          className="contents"
        >
          <UnderlineNav
            label={t("judging")}
            className="lg:hidden"
            value={mobileTab}
            onValueChange={setMobileTab}
            items={[
              { value: "queue", label: t("judgingQueue"), count: queueCount },
              { value: "stage", label: t("judgingTeamTab") },
            ]}
          />
          <div
            className={cn(
              "grid min-h-0 gap-x-(--column-gap) gap-y-(--space-within-section) xl:h-0 xl:flex-1",
              focusing ? "lg:grid-cols-1" : "lg:grid-cols-[22.5rem_minmax(0,1fr)]",
            )}
          >
            {!focusing && (
              <TabsContent
                value="queue"
                forceMount
                tabIndex={-1}
                className={cn(
                  "relative min-w-0 lg:border-r lg:pr-8 xl:-ml-1 xl:h-full xl:min-h-0 xl:overflow-y-auto xl:pl-1",
                  mobileTab !== "queue" && "max-lg:hidden",
                )}
              >
                <QueuePanel
                  view={view}
                  pace={pace.data}
                  isPaused={isPaused}
                  roomOccupied={active != null}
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
                  onEntryAction={entryAction}
                  onMoveToPosition={moveToPosition}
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
                        manualCall.call({
                          entryId: entry.id,
                          team: entryLabel(entry, t),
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
                  onSaveQuota={
                    canEditCapacity && activeRoomId
                      ? (quota) =>
                          mutate(
                            "room-capacity",
                            () => api.setRoomWaitingQuota(activeRoomId, quota),
                            t("roomCapacitySaved"),
                          )
                      : undefined
                  }
                  onOpenReview={selectReviewEntry}
                />
              </TabsContent>
            )}
            <TabsContent
              value="stage"
              forceMount
              tabIndex={-1}
              className={cn(
                "relative min-w-0 xl:-mx-1 xl:h-full xl:min-h-0 xl:overflow-y-auto xl:px-1",
                mobileTab !== "stage" && "max-lg:hidden",
              )}
            >
              {stage}
            </TabsContent>
          </div>
        </Tabs>
      )}
      {manualCall.question}
    </div>
  );
}
