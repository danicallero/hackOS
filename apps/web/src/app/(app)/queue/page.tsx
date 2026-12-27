"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import type { Language } from "@hackos/shared/locale";
import { resolveMirroredText } from "@hackos/shared/localized-text";
import type { I18nText } from "@hackos/shared/questions";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { UnderlineNav } from "@/components/common/underline-nav";
import { JudgingExportPanel } from "@/components/exports/judging-export-panel";
import { RoomManagement } from "@/components/queue/room-management";
import { IconButton } from "@/components/ui/icon-button";
import { Switch } from "@/components/ui/switch";
import { HoverHint } from "@/components/ui/tooltip";
import { useLiveQuery } from "@/hooks/use-live-query";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { errorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import {
  generateAllQueues,
  getAllRoomViews,
  getOperatorRoomViews,
  type RoomView,
} from "@/lib/queue";
import { useSessionContext } from "@/lib/session";
import { showErrorToast, toast } from "@/lib/toast";
import { useUrlTab } from "@/lib/url-tab";
import type { SseEnvelope } from "@/lib/use-event-source";
import { AllRoomsMenu } from "./all-rooms-menu";
import { GenerateQueuesAction } from "./generate-queues-action";
import { JudgingHoursNotice } from "./judging-hours-notice";
import { QueueOperatorConsole } from "./operator-console";
import { QueuesWorkspace } from "./plan/queues-workspace";
import { queueOperationsAccess } from "./queue-access";
import { QueuesPanel } from "./queues-panel";
import { TeamQueueSearch } from "./team-queue-search";

/** H29: events from an older server carry only the plain name. */
const eventRoomName = (name: unknown, translations: unknown, language: Language) =>
  typeof name === "string"
    ? resolveMirroredText(name, translations as I18nText | null | undefined, language)
    : null;

const OLD_TABS = { plan: "queues" } as const;

export default function QueueOperationsPage() {
  const { t, language } = useLocale();
  const { can, me } = useSessionContext();
  const canAdmin = can(CAPABILITIES.QUEUE_ADMIN);
  const canOperate = can(CAPABILITIES.QUEUE_OPERATE) || canAdmin;
  const canExport = can(CAPABILITIES.JUDGING_EXPORT);
  const { canViewRooms, canUse, defaultTab } = queueOperationsAccess({
    canOperate: can(CAPABILITIES.QUEUE_OPERATE),
    canAdmin,
    canJudge: can(CAPABILITIES.JUDGE_PANEL),
    canManageSponsors: can(CAPABILITIES.SPONSORS_MANAGE),
    isSponsorRep: Boolean(me?.isSponsorRep),
  });
  // A queue no room serves is only reachable from the queues view.
  const { tab: requestedTab, navItem } = useUrlTab({
    values: canAdmin
      ? (["rooms", "queues", "configuration"] as const)
      : (["rooms", "queues"] as const),
    defaultValue: defaultTab,
    aliases: OLD_TABS,
  });
  const tab = canViewRooms ? requestedTab : "queues";
  const [actionHostNode, setActionHostNode] = useState<HTMLDivElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [generations, setGenerations] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  // Older clients stored "1"/"0".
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
        const room = eventRoomName(data.roomName, data.roomNameI18n, language) ?? t("noLocation");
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
      const room = eventRoomName(data.room_name, data.room_name_i18n, language);
      toast.info(room ? `${team}, ${room}` : team, {
        compactTitle: t("toastNotifyEntry"),
        description: t("teamAskedToEnter"),
        duration: 5_000,
      });
    },
    [t, language],
  );

  const roomViews = useLiveQuery<RoomView[]>(
    // A judge who operates nothing may only read what the public screens show.
    () =>
      canOperate
        ? getOperatorRoomViews()
        : getAllRoomViews().then((rooms) => rooms.filter((room) => !room.idle)),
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
      const result = await generateAllQueues();
      toast.success(
        t("queuesGenerated", {
          inserted: result.inserted + result.revived,
          challenges: result.challenges.length,
        }),
        { compactTitle: t("generateQueues") },
      );
      setGenerations((count) => count + 1);
      void roomViews.refetch();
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
      <PageState
        title={t("couldNotLoadQueueOps")}
        description={errorText(roomViews.error, t, t("tryAgain"))}
        error={roomViews.error}
        onRetry={() => roomViews.refetch()}
      />
    );
  }

  const searchToggle = canViewRooms && (
    <IconButton
      variant="outline"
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
      canOperate={canOperate}
      canAdmin={canAdmin}
      onClose={() => setSearchOpen(false)}
      onChanged={() => {
        void roomViews.refetch();
      }}
    />
  );

  const showAllRoomsMenu = canAdmin && tab === "rooms" && rooms.length > 0;
  const actionHost = canAdmin && tab === "configuration" && (
    <div ref={setActionHostNode} className="contents" />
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
                navItem("rooms", t("rooms")),
                navItem("queues", t("queueTeamQueues")),
                ...(canAdmin ? [navItem("configuration", t("roomConfigurationTitle"))] : []),
              ]}
            />
          )
        }
        primaryAction={
          canAdmin && tab === "queues" ? (
            <GenerateQueuesAction
              busy={busy}
              planning={planning}
              onGenerate={() => void onGenerate()}
            />
          ) : (
            actionHost
          )
        }
        secondaryActions={
          (tab === "queues" || canExport || showAllRoomsMenu) && (
            <>
              {tab === "queues" && searchToggle}
              {canExport && <JudgingExportPanel />}
              {showAllRoomsMenu && (
                <AllRoomsMenu rooms={rooms} onChanged={() => void roomViews.refetch()} />
              )}
            </>
          )
        }
      />

      {canViewRooms && tab === "queues" && searchPanel}

      {canViewRooms &&
        tab === "rooms" &&
        (rooms.length === 0 ? (
          <EmptyState
            art="list"
            title={t("noRoomsYet")}
            description={canAdmin ? t("noRoomsYetDescription") : undefined}
          />
        ) : (
          <QueueOperatorConsole
            rooms={rooms}
            canOperate={canOperate}
            connected={roomViews.connected}
            hasConnected={roomViews.hasConnected}
            above={
              <>
                {canOperate && rooms.some((room) => !room.state?.is_paused) && (
                  <JudgingHoursNotice canEdit={canAdmin} />
                )}
                {searchPanel}
              </>
            }
            toolbar={
              <>
                <HoverHint text={t("arrivalHintsDescription")}>
                  <label
                    className="text-muted-foreground flex items-center gap-2 text-sm whitespace-nowrap"
                    htmlFor="arrival-hints"
                  >
                    <Switch
                      id="arrival-hints"
                      checked={arrivalHints}
                      onCheckedChange={setArrivalHints}
                    />
                    {t("arrivalHints")}
                  </label>
                </HoverHint>
                {searchToggle}
              </>
            }
            onChanged={() => {
              void roomViews.refetch();
            }}
          />
        ))}
      {tab === "queues" &&
        (canAdmin ? (
          <QueuesWorkspace revision={generations} onPlanning={setPlanning} />
        ) : (
          <QueuesPanel />
        ))}
      {canAdmin && tab === "configuration" && (
        <RoomManagement embedded actionHost={actionHostNode} />
      )}
    </PageLayout>
  );
}
