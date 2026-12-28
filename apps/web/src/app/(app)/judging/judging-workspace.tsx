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
import { PageState } from "@/components/common/page-state";
import { PageTitle } from "@/components/common/page-title";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { useManualCall } from "@/components/common/use-manual-call";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useMediaQuery } from "@/hooks/use-media-query";
import { confirmDiscardUnsavedChanges } from "@/hooks/use-unsaved-changes-guard";
import { ApiError } from "@/lib/api";
import type { Challenge } from "@/lib/challenges";
import { useCompanionWindowPreference } from "@/lib/companion-window";
import { formatEventClock } from "@/lib/datetime";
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
import { entryLabel, queueErrorToastContent } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { JudgingHeaderActions, JudgingLiveBar, JudgingRoomSelect } from "./judging-live-bar";
import { useJudgingSource } from "./judging-source";
import { IdleStage } from "./judging-stage";
import { PendingReviewDrafts } from "./pending-review-drafts";
import { EntryLinks, ProjectPanel } from "./project-panel";
import { QueuePanel } from "./queue-panel";
import { ReviewForm } from "./review-form";
import { BigTeamClock } from "./team-clock";
import { DeskHalves, TeamHeader } from "./team-page";
import { StageBar } from "./team-stage";
import { useDeskTeam } from "./use-desk-team";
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
  const wide = useMediaQuery("(min-width: 1024px)");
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
    isSponsorRep: me?.isSponsorRep ?? false,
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
  // #1014: the review form saves on leaving an entry and reports only what it cannot
  // save, so only that asks before switching.
  const [reviewEditsAtRisk, setReviewEditsAtRisk] = useState(false);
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
      resourceKey: [cacheScope, "room-pace", activeRoomId, effectiveChallengeId],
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
  // A representative who also runs the queue sees other companies' rooms, whose queues the API refuses them.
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
  const canOpenQueue =
    !demo &&
    (managesAllQueues || (isRep && ownQueues.data?.some((queue) => queue.id === roomQueueId)));
  const queueHref =
    roomQueueId !== null && canOpenQueue ? `/queue/queues/${roomQueueId}` : undefined;

  const activeChallenge = useMemo(
    () => challenges.find((c) => c.id === effectiveChallengeId) ?? null,
    [challenges, effectiveChallengeId],
  );

  const activeId = roomView.data?.active?.id ?? null;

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

  const refreshLive = useCallback(() => {
    if (activeRoomId) {
      invalidateServerState([cacheScope, "room-view", activeRoomId]);
      invalidateServerState([cacheScope, "room-pace", activeRoomId, effectiveChallengeId]);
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
    async (
      key: string,
      action: () => Promise<unknown>,
      success: string | null,
      undo?: () => void,
    ) => {
      setBusy(key);
      setActionError(null);
      try {
        if ((await action()) === false) return;
        if (success) toast.success(success, { compactTitle: t("judging"), undo });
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

  const { shown: reviewTarget, ended, open: openTeam, tab, setTab } = useDeskTeam(roomView.data);
  const reviewTargetId = reviewTarget?.id ?? null;
  const selectReviewEntry = async (entry: QueueEntry | null) => {
    if (!(await confirmDiscardUnsavedChanges(reviewEditsAtRisk))) return false;
    // Beside the form the list stays, to go from one evaluation to the next.
    openTeam(entry, entry && wide ? "queue" : null);
    return true;
  };
  // H44: judged without a form, unless this team was evaluated before the choice changed.
  const scoring = roomView.data?.challenge?.scoring;
  const hasForm =
    scoring !== "none" ||
    roomView.data?.evaluated?.some(
      (entry) => entry.id === reviewTargetId && entry.review_status !== null,
    ) === true;
  const hasComeIn = reviewTargetId === activeId || reviewTarget?.status === "completed";
  const reviewable =
    canJudge && activeRoomId != null && reviewTarget != null && hasForm && hasComeIn;
  // The room's shared sheet is for its scorer to finish.
  const scorerId = roomView.data?.scorer?.id;
  const fillsIn =
    canJudge &&
    scoring !== "none" &&
    (scoring !== "room_scorer" || scorerId === undefined || scorerId === me?.id);
  const toFinish = fillsIn
    ? (roomView.data?.evaluated ?? []).filter((entry) => entry.review_status !== "submitted")
    : [];

  const { focusMode, changeFocusMode } = useFocusPreference(!demo);
  const { windowOnLinks, changeWindowOnLinks } = useCompanionWindowPreference();
  const { windowOpen, moveReviewToWindow } = useReviewWindow(
    reviewable,
    reviewTargetId,
    activeRoomId,
    t,
    // The companion window is another document: it cannot see a simulation.
    windowOnLinks && !demo,
  );

  useFocusSidebar(focusMode && reviewable && wide && !windowOpen);

  const title = t(demo ? "judgingDemoTitle" : "judging");
  if (!canUse) {
    return <AccessDenied ask={t("judgingAccessDeniedDesc")} />;
  }
  if (!roomsLoading && !roomsError && rooms.length === 0) {
    return (
      <PageState
        title={title}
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
  /** False when another judge of the room did it first: this desk catches up and says nothing. */
  const roomStep = async (
    entry: QueueEntry,
    action: Parameters<typeof api.entryAction>[1],
    body?: Record<string, unknown>,
  ) => {
    try {
      await api.entryAction(entry.id, action, body);
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 409 || activeRoomId === null) throw err;
      const now = (await api.getRoomView(activeRoomId)).active;
      const overtaken =
        action === "bring-in"
          ? now !== null
          : now?.id !== entry.id ||
            now.status !== entry.status ||
            Boolean(now.presentation_paused_at) !== Boolean(entry.presentation_paused_at);
      if (!overtaken) throw err;
      refreshRoomView();
      return false;
    }
  };
  const blocked = new Set((view?.crossRoomSkips ?? []).map((skip) => skip.entryId));
  const canCall = (canOperate || canJudge) && !isPaused;
  const stageProps = {
    active,
    next: view?.called[0] ?? null,
    waiting: (canCall && view?.next.find((entry) => !blocked.has(entry.id))) || null,
    onCall: (entry: QueueEntry) => handleManualCall(entry, "called"),
    canJudge,
    busy,
    preparationSeconds: pace.data?.configuredPreparationSeconds ?? null,
    presentationMinutes: pace.data?.effectiveMinutesPerTeam ?? null,
    onStageAction: (
      entry: QueueEntry,
      action: Parameters<typeof api.entryAction>[1],
      success: string,
      body?: Record<string, unknown>,
    ) =>
      void mutate(
        `${action}-${entry.id}`,
        () => roomStep(entry, action, body),
        // The bar already says what the room has just become.
        action === "send-back" || action === "no-show" ? success : null,
      ),
  };
  const queue = view && (
    <QueuePanel
      view={view}
      toFinish={toFinish}
      pace={pace.data}
      isPaused={isPaused}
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
      onOpenReview={selectReviewEntry}
    />
  );
  // H44: judged somewhere else, the turn's clock is what this desk is for.
  const bigClock = !reviewable && active !== null && active.id === reviewTargetId && !windowOpen;
  const renderTeam = (entry: QueueEntry, room: RoomView) => {
    const halves = (
      main?: React.ComponentProps<typeof DeskHalves>["main"],
      privateNotes?: React.ReactNode,
    ) => (
      <DeskHalves
        wide={wide}
        tab={tab}
        onTab={setTab}
        main={main}
        notes={privateNotes}
        project={<ProjectPanel key={entry.id} entry={entry} />}
        queue={queue}
        queueCount={room.called.length + room.next.length}
      />
    );
    if (reviewable && !windowOpen)
      return (
        <ReviewForm
          key={entry.id}
          entry={entry}
          challenge={activeChallenge}
          panel={room.challenge?.judging_panel_criteria ?? null}
          roomId={activeRoomId}
          scorerId={scorerId}
          canJudge={reviewable}
          onUnsavedEditsAtRisk={setReviewEditsAtRisk}
          layout={({ status, form, notes }) =>
            halves({ title: t("scoring"), status, body: form }, notes)
          }
        />
      );
    return halves(
      bigClock && active
        ? {
            title: t("judgingClock"),
            body: (
              <BigTeamClock
                entry={active}
                preparationSeconds={stageProps.preparationSeconds}
                presentationMinutes={stageProps.presentationMinutes}
              />
            ),
          }
        : undefined,
    );
  };
  const whereIs = (entry: QueueEntry) => {
    if (entry.id === activeId) return t("judgingInRoom");
    if (entry.status === "completed") {
      const time = entry.completed_at && formatEventClock(entry.completed_at);
      return time ? t("judgingPresentedAt", { time }) : t("evaluationFilterEvaluated");
    }
    return t(entry.status === "called" ? "judgingAtDoor" : "judgingQueue");
  };
  const teamActions = (entry: QueueEntry) => {
    if (entry.status !== "completed") return null;
    return (
      <Button
        {...judgingAnchor(JUDGING_ANCHORS.callBack, entry.id)}
        variant="outline"
        disabled={busy != null || !canCall}
        loading={busy === `manual-${entry.id}`}
        onClick={() => handleManualCall(entry, "called")}
      >
        {t("callTeamBack")}
      </Button>
    );
  };
  const idle = (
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
        view?.challenge && view.challenge.scoring !== "none"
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
      sendBack={active ? { active, canJudge, onStageAction: stageProps.onStageAction } : undefined}
    />
  );

  const roomSelect = (
    <JudgingRoomSelect
      rooms={rooms}
      activeRoomId={activeRoomId}
      roomsLoading={roomsLoading}
      onSelectRoom={async (id) => {
        if (!(await selectReviewEntry(null))) return;
        setRoomId(id);
      }}
    />
  );

  return (
    // At xl the stage and rail scroll on their own, never the outer page.
    <div className="flex min-h-0 flex-col gap-4 xl:flex-1" data-wide data-judging-page>
      {/* The only title in sight is the team's: the sidebar already says where this is. */}
      <header className="flex shrink-0 flex-wrap items-center gap-x-(--space-within-section) gap-y-1">
        <PageTitle title={title} />
        <h1 className="sr-only">{title}</h1>
        <div className="min-w-0 max-md:flex-1 max-md:pl-(--shell-trigger-room)">{roomSelect}</div>
        <div className="flex shrink-0 items-center gap-2 md:order-last">{headerActions}</div>
        {view && (
          <div className="min-w-0 max-md:basis-full md:flex-1">
            <JudgingLiveBar
              connected={demo || roomView.connected}
              hasConnected={roomView.hasConnected}
              progress={progress.data}
              pace={pace.data}
              queueHref={queueHref}
            />
          </div>
        )}
        {demoControls && <div className="order-last basis-full">{demoControls}</div>}
      </header>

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
        <>
          {reviewTarget === null ? (
            // With the queue empty, the evaluated teams are still there to open or call back.
            <div className="grid min-h-0 flex-1 content-start gap-(--column-gap) lg:grid-cols-2">
              {idle}
              {Boolean(view.evaluated?.length) && (
                <div className="min-w-0 lg:order-first">{queue}</div>
              )}
            </div>
          ) : (
            <>
              <TeamHeader
                entry={reviewTarget}
                where={whereIs(reviewTarget)}
                back={active && active.id !== reviewTargetId ? active : null}
                onBack={() => void selectReviewEntry(null)}
                links={
                  <EntryLinks
                    key={reviewTarget.id}
                    entry={reviewTarget}
                    onExternalOpen={() => void moveReviewToWindow()}
                  />
                }
                actions={teamActions(reviewTarget)}
              />
              {renderTeam(reviewTarget, view)}
            </>
          )}
          <StageBar
            {...stageProps}
            shownId={reviewTargetId}
            ended={ended}
            bigClock={bigClock}
            onOpenTeam={() => void selectReviewEntry(null)}
          />
        </>
      )}
      {manualCall.question}
    </div>
  );
}
