"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { UnderlineNav } from "@/components/common/underline-nav";
import { JudgingExportPanel } from "@/components/exports/judging-export-panel";
import { RoomManagement } from "@/components/queue/room-management";
import { Switch } from "@/components/ui/switch";
import type { SseEnvelope } from "@/hooks/use-event-source";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { errorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { enqueueAllChallengeQueues, getAllRoomViews, type RoomView } from "@/lib/queue";
import { useSessionContext } from "@/lib/session";
import { showErrorToast, toast } from "@/lib/toast";
import { useUrlTab } from "@/lib/url-tab";
import { GenerateQueuesAction } from "./generate-queues-action";
import { QueueOperatorConsole } from "./operator-console";
import { queueOperationsAccess } from "./queue-access";
import { QueuesPanel } from "./queues-panel";
import { TeamQueueSearch } from "./team-queue-search";

export default function QueueOperationsPage() {
  const { t } = useLocale();
  const { can, me } = useSessionContext();
  const canAdmin = can(CAPABILITIES.QUEUE_ADMIN);
  const canExport = can(CAPABILITIES.JUDGING_EXPORT);
  const { canViewRooms, canUse, defaultTab } = queueOperationsAccess({
    canOperate: can(CAPABILITIES.QUEUE_OPERATE),
    canAdmin,
    canJudge: can(CAPABILITIES.JUDGE_PANEL),
    canManageSponsors: can(CAPABILITIES.SPONSORS_MANAGE),
    isSponsorRep: Boolean(me?.isSponsorRep),
  });
  // Two projections of the same thing, as header views (docs/ui-standard.md §3):
  // rooms working queues, and the queues themselves. A queue no room serves is
  // only reachable from the second.
  const { tab: requestedTab, hrefFor } = useUrlTab({
    values: canAdmin
      ? (["rooms", "queues", "configuration"] as const)
      : (["rooms", "queues"] as const),
    defaultValue: defaultTab,
  });
  const tab = canViewRooms ? requestedTab : "queues";
  const [roomActionHost, setRoomActionHost] = useState<HTMLDivElement | null>(null);
  const isMobile = useIsMobile();
  const [busy, setBusy] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // Stored as "1"/"0" before it was JSON; either reads back truthy/falsy.
  const [storedArrivalHints, setArrivalHints] = usePersistedState<boolean | 0 | 1>(
    "queue-ops-arrival-hints",
    false,
    { storage: "local" },
  );
  const arrivalHints = Boolean(storedArrivalHints);
  const arrivalHintsRef = useRef(arrivalHints);
  useEffect(() => {
    arrivalHintsRef.current = arrivalHints;
  }, [arrivalHints]);

  const announceTeamEnter = useCallback(
    (event: SseEnvelope) => {
      if (event.type === EVENTS.QUEUE_TEAM_CALLED) {
        if (!arrivalHintsRef.current) return;
        if (!event.data || typeof event.data !== "object") return;
        const data = event.data as Record<string, unknown>;
        const team = typeof data.teamName === "string" ? data.teamName : t("challengeFallback");
        const room = typeof data.roomName === "string" ? data.roomName : t("noLocation");
        toast.info(team, {
          compactTitle: t("toastTeamCalled"),
          description: t("teamShouldArriveDescription", { room }),
          duration: 5_000,
        });
        return;
      }
      if (event.type !== EVENTS.QUEUE_NOTIFY_ENTER || !event.data || typeof event.data !== "object")
        return;
      const data = event.data as Record<string, unknown>;
      const team = typeof data.team_name === "string" ? data.team_name : t("challengeFallback");
      const room = typeof data.room_name === "string" ? data.room_name : null;
      toast.info(room ? `${team} · ${room}` : team, {
        compactTitle: t("toastNotifyEntry"),
        description: t("teamAskedToEnter"),
        duration: 5_000,
      });
    },
    [t],
  );

  const roomViews = useLiveQuery<RoomView[]>(
    () => getAllRoomViews(),
    REALTIME_SCOPES.QUEUE,
    [
      EVENTS.QUEUE_ENTRY_CHANGED,
      EVENTS.QUEUE_ROOM_CHANGED,
      EVENTS.QUEUE_NOTIFY_ENTER,
      EVENTS.QUEUE_TEAM_CALLED,
    ],
    { enabled: canViewRooms, onEvent: announceTeamEnter, resourceKey: ["queue", "room-views"] },
  );

  const rooms = useMemo(() => roomViews.data ?? [], [roomViews.data]);

  const onGenerate = useCallback(async () => {
    setBusy(true);
    try {
      const result = await enqueueAllChallengeQueues();
      toast.success(
        t("queuesGenerated", { inserted: result.inserted, challenges: result.challenges.length }),
        { compactTitle: t("generateQueues") },
      );
      roomViews.refetch();
    } catch (err) {
      showErrorToast(err, t("couldNotGenerateQueues"), { compactTitle: t("generateQueues") });
    } finally {
      setBusy(false);
    }
  }, [roomViews, t]);

  if (!canUse) {
    return <AccessDenied ask={t("queueOpsAccessDeniedDesc")} />;
  }

  if (canViewRooms && roomViews.loading) {
    return (
      <PageLayout width="workspace">
        <PageHeader title={t("queueOperations")} />
        <SkeletonRegion>
          <SkeletonRows rows={6} meta />
        </SkeletonRegion>
      </PageLayout>
    );
  }

  if (canViewRooms && roomViews.error) {
    return (
      <PageLayout>
        <PageHeader title={t("queueOperations")} />
        <EmptyState
          art="warning"
          title={t("couldNotLoadQueueOps")}
          description={errorText(roomViews.error, t, t("tryAgain"))}
        />
      </PageLayout>
    );
  }

  const searchToggle = canViewRooms && (
    <IconButton
      variant={searchOpen ? "secondary" : "outline"}
      label={t("queueOpenSearch")}
      aria-expanded={searchOpen}
      onClick={() => setSearchOpen((open) => !open)}
    >
      <MagnifyingGlassIcon aria-hidden="true" />
    </IconButton>
  );
  const searchPanel = searchOpen && (
    <TeamQueueSearch
      rooms={rooms}
      canOperate={can(CAPABILITIES.QUEUE_OPERATE) || canAdmin}
      canAdmin={canAdmin}
      onClose={() => setSearchOpen(false)}
      onChanged={() => {
        roomViews.refetch();
      }}
    />
  );

  const roomCreateHost = canAdmin && tab === "configuration" && (
    <div ref={setRoomActionHost} className="contents" />
  );

  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("queueOperations")}
        nav={
          canViewRooms && (
            <UnderlineNav
              label={t("queueOperations")}
              items={[
                { value: "rooms" as const, label: t("allRoomsOverview") },
                { value: "queues" as const, label: t("judgingQueues") },
                ...(canAdmin
                  ? [{ value: "configuration" as const, label: t("roomConfigurationTitle") }]
                  : []),
              ].map(({ value, label }) => ({
                href: hrefFor(value),
                label,
                current: tab === value,
              }))}
            />
          )
        }
        mobileAction={isMobile && roomCreateHost}
        primaryAction={
          canAdmin && tab === "queues" ? (
            <GenerateQueuesAction busy={busy} onGenerate={() => void onGenerate()} />
          ) : (
            !isMobile && roomCreateHost
          )
        }
        secondaryActions={
          (tab === "queues" || canExport) && (
            <>
              {tab === "queues" && searchToggle}
              {canExport && <JudgingExportPanel />}
            </>
          )
        }
      />

      {canViewRooms && tab === "queues" && searchPanel}

      {canViewRooms &&
        tab === "rooms" &&
        (rooms.length === 0 ? (
          <EmptyState art="list" title={t("noRoomsYet")} description={t("noRoomsYetDescription")} />
        ) : (
          <QueueOperatorConsole
            rooms={rooms}
            canOperate={can(CAPABILITIES.QUEUE_OPERATE) || canAdmin}
            connected={roomViews.connected}
            hasConnected={roomViews.hasConnected}
            above={searchPanel}
            toolbar={
              <>
                {/* A preference of this console, so it sits with its figures, not with the page's actions. */}
                <label
                  className="text-muted-foreground flex items-center gap-2 text-sm whitespace-nowrap"
                  htmlFor="arrival-hints"
                  title={t("arrivalHintsDescription")}
                >
                  <Switch
                    id="arrival-hints"
                    checked={arrivalHints}
                    onCheckedChange={setArrivalHints}
                  />
                  {t("arrivalHints")}
                </label>
                {searchToggle}
              </>
            }
            onChanged={() => {
              roomViews.refetch();
            }}
          />
        ))}
      {tab === "queues" && (
        // docs/ui-standard.md §1, T1s: a short grouped list sits at reading width.
        <div className="max-w-(--page-width-reading)">
          <QueuesPanel />
        </div>
      )}
      {canAdmin && tab === "configuration" && (
        <RoomManagement embedded actionHost={roomActionHost} />
      )}
    </PageLayout>
  );
}
