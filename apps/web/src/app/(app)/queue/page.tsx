"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { Spinner } from "@/components/common/spinner";
import { TabBar } from "@/components/common/tab-bar";
import { JudgingExportPanel } from "@/components/exports/judging-export-panel";
import { RoomManagement } from "@/components/queue/room-management";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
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
  // Two projections of the same thing (DESIGN §5: sub-views are a TabBar, not
  // another nav item): rooms working queues, and the queues themselves. A
  // queue no room serves is only reachable from the second.
  const { tab: requestedTab, setTab } = useUrlTab({
    values: canAdmin
      ? (["rooms", "queues", "configuration"] as const)
      : (["rooms", "queues"] as const),
    defaultValue: defaultTab,
  });
  const tab = canViewRooms ? requestedTab : "queues";
  const tabsRef = useRef<HTMLDivElement>(null);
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: tab and loading only retrigger keeping the active tab visible.
  useEffect(() => {
    const bar = tabsRef.current;
    const selected = bar?.querySelector<HTMLElement>('[data-state="active"]');
    if (!bar || !selected) return;
    const bounds = bar.getBoundingClientRect();
    const active = selected.getBoundingClientRect();
    if (active.right > bounds.right) bar.scrollLeft += active.right - bounds.right;
    else if (active.left < bounds.left) bar.scrollLeft -= bounds.left - active.left;
  }, [tab, roomViews.loading]);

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
      <div className="flex items-center justify-center py-20">
        <Spinner className="size-6" />
      </div>
    );
  }

  if (canViewRooms && roomViews.error) {
    return (
      <PageLayout>
        <PageHeader title={t("queueOperations")} />
        <EmptyState
          title={t("couldNotLoadQueueOps")}
          description={errorText(roomViews.error, t, t("tryAgain"))}
        />
      </PageLayout>
    );
  }

  const roomCreateHost = canAdmin && tab === "configuration" && (
    <div ref={setRoomActionHost} className="contents" />
  );

  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("queueOperations")}
        mobileAction={isMobile && roomCreateHost}
        primaryAction={
          canAdmin && tab === "queues" ? (
            <GenerateQueuesAction busy={busy} onGenerate={() => void onGenerate()} />
          ) : (
            !isMobile && roomCreateHost
          )
        }
        secondaryActions={
          <div className="flex flex-wrap items-center gap-2">
            {tab === "rooms" && (
              <div className="flex h-[var(--control-height-compact)] items-center">
                <label
                  className="text-muted-foreground flex items-center gap-2 text-sm"
                  htmlFor="arrival-hints"
                  title={t("arrivalHintsDescription")}
                >
                  <Switch
                    size="sm"
                    id="arrival-hints"
                    checked={arrivalHints}
                    onCheckedChange={setArrivalHints}
                  />
                  {t("arrivalHints")}
                </label>
              </div>
            )}
            {canExport && <JudgingExportPanel />}
          </div>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <div className="flex items-center gap-2">
          <TabBar
            ref={tabsRef}
            aria-label={t("queueOperations")}
            className="min-w-0 flex-1 justify-start max-sm:group-data-[orientation=horizontal]/tabs:h-auto max-sm:items-stretch max-sm:[&_[role=tab]]:h-auto max-sm:[&_[role=tab]]:min-w-0 max-sm:[&_[role=tab]]:px-1 max-sm:[&_[role=tab]]:py-2 max-sm:[&_[role=tab]]:text-center max-sm:[&_[role=tab]]:text-xs max-sm:[&_[role=tab]]:whitespace-normal"
          >
            {canViewRooms && <TabsTrigger value="rooms">{t("allRoomsOverview")}</TabsTrigger>}
            <TabsTrigger value="queues">{t("judgingQueues")}</TabsTrigger>
            {canAdmin && (
              <TabsTrigger value="configuration">{t("roomConfigurationTitle")}</TabsTrigger>
            )}
          </TabBar>
          {canViewRooms && tab !== "configuration" && (
            <Button
              variant={searchOpen ? "secondary" : "outline"}
              size="icon-sm"
              aria-label={t("queueOpenSearch")}
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen((open) => !open)}
            >
              <MagnifyingGlassIcon aria-hidden="true" className="size-4" />
            </Button>
          )}
        </div>

        {canViewRooms && searchOpen && (
          <TeamQueueSearch
            rooms={rooms}
            canOperate={can(CAPABILITIES.QUEUE_OPERATE) || canAdmin}
            canAdmin={canAdmin}
            onClose={() => setSearchOpen(false)}
            onChanged={() => {
              roomViews.refetch();
            }}
          />
        )}

        {canViewRooms && (
          <TabsContent value="rooms" className="pt-2">
            {rooms.length === 0 ? (
              <EmptyState title={t("noRoomsYet")} description={t("noRoomsYetDescription")} />
            ) : (
              <QueueOperatorConsole
                rooms={rooms}
                canOperate={can(CAPABILITIES.QUEUE_OPERATE) || canAdmin}
                onChanged={() => {
                  roomViews.refetch();
                }}
              />
            )}
          </TabsContent>
        )}

        <TabsContent value="queues" className="pt-2">
          <QueuesPanel />
        </TabsContent>
        {canAdmin && (
          <TabsContent value="configuration" className="pt-2">
            <RoomManagement embedded actionHost={roomActionHost} />
          </TabsContent>
        )}
      </Tabs>
    </PageLayout>
  );
}
