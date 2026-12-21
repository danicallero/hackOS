"use client";

// Queue and judging panel (H29-H40). The layout follows the older judging
// panel's room header + left queue + right presentation/review structure, but
// uses this app's shared API wrappers, cards, tabs and form controls.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS } from "@hackos/shared/events";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { CountChip } from "@/components/common/count-chip";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { PageState } from "@/components/common/page-state";
import { PlainButton } from "@/components/common/plain-button";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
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
import { JudgingHeaderActions, JudgingLiveBar, JudgingRoomSelect } from "./judging-live-bar";
import { useJudgingSource } from "./judging-source";
import { IdleStage } from "./judging-stage";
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
  const [roomsError, setRoomsError] = useState<{ message: string; retryable: boolean } | null>(
    null,
  );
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

  // On a phone the team that just came in is what to look at next.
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
      // A judge outside the challenge directory reads each room's challenge from its view.
      const [roomRows, challengeRows] = await Promise.all([
        api.listRooms(),
        canListChallenges ? api.listChallenges() : Promise.resolve([]),
      ]);
      setRooms(roomRows);
      setChallenges(challengeRows);
    } catch (err) {
      setRoomsError({
        message: apiErrorText(err, t, t("couldNotLoadQueueSetup")),
        retryable: !(err instanceof ApiError) || err.status === 429 || err.status >= 500,
      });
    } finally {
      setRoomsLoading(false);
    }
  }, [api, canUse, canListChallenges, t]);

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
    async (key: string, action: () => Promise<unknown>, success: string, undo?: () => void) => {
      setBusy(key);
      setActionError(null);
      try {
        await action();
        toast.success(success, {
          compactTitle: t("judging"),
          ...(undo && { duration: 6_000, action: { label: t("undo"), onClick: undo } }),
        });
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
  useFocusSidebar(focusing);

  if (!canUse) {
    return <AccessDenied ask={t("judgingAccessDeniedDesc")} />;
  }
  if (!roomsLoading && !roomsError && rooms.length === 0) {
    return (
      <PageState
        title={t(demo ? "judgingDemoTitle" : "judging")}
        description={t("noJudgingRoomsAvailable")}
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

  const reviewEntry = reviewTarget;
  const showForm = reviewEntry != null && !windowOpen;
  const closeReview = async () => {
    if (await confirmDiscardUnsavedChanges(reviewEditsAtRisk)) setSelectedReviewEntry(null);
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

  const queueCount = view?.next.length ?? 0;
  const stage = !view ? null : active ? (
    focusing && formEntry ? (
      <div className="grid min-h-0 gap-(--page-section-gap) xl:h-full xl:grid-cols-2">
        <div className="min-h-0 xl:overflow-y-auto">{projectPanel}</div>
        <div className="min-h-96 xl:min-h-0">{renderForm(formEntry)}</div>
      </div>
    ) : (
      <div className="space-y-(--page-section-gap)">
        {projectPanel}
        {showForm && formEntry && <div className="min-h-96">{renderForm(formEntry)}</div>}
      </div>
    )
  ) : showForm && reviewEntry ? (
    <div className="min-h-96 xl:h-full">{renderForm(reviewEntry)}</div>
  ) : (
    <IdleStage
      isPaused={isPaused}
      isFinished={isFinished}
      canViewResults={!demo && (canAdmin || Boolean(me?.isSponsorRep))}
    />
  );

  const headerActions = (
    <JudgingHeaderActions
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
        activeRoomId &&
        mutate(
          "pause",
          () => api.pauseRoom(activeRoomId),
          t("roomPaused"),
          () => mutate("pause", () => api.resumeRoom(activeRoomId), t("roomResumed")),
        )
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
    // App-like layout at xl: the header and live bar stay put, and the stage and the
    // rail each scroll on their own, so the outer page never does.
    <div className="flex min-h-0 flex-col gap-4 xl:flex-1" data-wide data-judging-page>
      <PageHeader
        title={t(demo ? "judgingDemoTitle" : "judging")}
        // Desktop keeps the room in the title row so no extra fixed row eats the stage;
        // phones keep it under the title with the state and menu, a long name on its own line.
        titleState={isMobile ? undefined : roomSelect}
        nav={
          isMobile ? (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
              {roomSelect}
              <div className="ml-auto flex shrink-0 items-center gap-2">{headerActions}</div>
            </div>
          ) : undefined
        }
        secondaryActions={isMobile ? undefined : headerActions}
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
        <SkeletonRegion>
          <SkeletonRows rows={5} meta />
        </SkeletonRegion>
      ) : roomsError ? (
        <ContextualError
          message={roomsError.message}
          onRetry={roomsError.retryable ? () => void loadRooms() : undefined}
        />
      ) : !view ? (
        <p className="text-muted-foreground text-sm">{t("noRoomSelected")}</p>
      ) : (
        <>
          <div
            role="tablist"
            aria-label={t("judging")}
            className="flex h-10 gap-(--page-section-gap) border-b lg:hidden"
          >
            {(["queue", "stage"] as const).map((tab) => (
              <PlainButton
                key={tab}
                type="button"
                role="tab"
                aria-selected={mobileTab === tab}
                onClick={() => setMobileTab(tab)}
                className={cn(
                  "-mb-px flex items-center gap-2 border-b-2 type-label",
                  mobileTab === tab
                    ? "border-foreground text-foreground"
                    : "text-muted-foreground border-transparent",
                )}
              >
                {tab === "stage" ? t("judgingTeamTab") : t("judgingQueue")}
                {tab === "queue" && <CountChip>{queueCount}</CountChip>}
              </PlainButton>
            ))}
          </div>
          <div
            className={cn(
              "grid min-h-0 gap-(--page-section-gap) xl:h-0 xl:flex-1",
              focusing ? "lg:grid-cols-1" : "lg:grid-cols-[22.5rem_minmax(0,1fr)]",
            )}
          >
            {!focusing && (
              <div
                className={cn(
                  "min-w-0 lg:border-r lg:pr-8 xl:h-full xl:min-h-0 xl:overflow-y-auto",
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
                  onSaveQuota={
                    canAdmin && activeRoomId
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
              </div>
            )}
            <div
              className={cn(
                "min-w-0 xl:h-full xl:min-h-0 xl:overflow-y-auto",
                mobileTab !== "stage" && "max-lg:hidden",
              )}
            >
              {stage}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
