"use client";

import { resolveRoom } from "@hackos/shared/localized-text";
import { ArrowLineDownIcon } from "@phosphor-icons/react/dist/csr/ArrowLineDown";
import { ArrowLineUpIcon } from "@phosphor-icons/react/dist/csr/ArrowLineUp";
import { DoorOpenIcon } from "@phosphor-icons/react/dist/csr/DoorOpen";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { useMemo, useState } from "react";
import { EmptyLine } from "@/components/common/empty-state";
import { LaneGrid, LaneSection, LiveBar } from "@/components/common/live-bar";
import { MoreMenu } from "@/components/common/more-menu";
import { PageRow, RowList } from "@/components/common/page-section";
import { useManualCall } from "@/components/common/use-manual-call";
import { useRoomSwitch } from "@/components/queue/room-switch";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { LinkButton } from "@/components/ui/link-button";
import { HoverHint } from "@/components/ui/tooltip";
import { textForDisplay } from "@/lib/challenges";
import { type Translate, useLocale } from "@/lib/i18n";
import { entryAction, moveQueueEntryToPosition, type QueueEntry, type RoomView } from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { operatorRowsForRooms, queuedTeams, sortOperatorRows } from "./operator-console-model";

type OperatorAction =
  | "notify-enter"
  | "remind-waiting"
  | "manual-call"
  | "requeue"
  | "absent"
  | "top";

export function QueueOperatorConsole({
  rooms,
  canOperate,
  connected,
  hasConnected = true,
  toolbar,
  above,
  onChanged,
}: {
  rooms: RoomView[];
  canOperate: boolean;
  connected: boolean;
  hasConnected?: boolean;
  toolbar?: React.ReactNode;
  above?: React.ReactNode;
  onChanged: () => void;
}) {
  const { t } = useLocale();
  const [busy, setBusy] = useState<string | null>(null);
  const manualCall = useManualCall();
  const { switchRoom, busyRoomId, question } = useRoomSwitch(onChanged);
  const activeRooms = useMemo(() => rooms.filter((room) => !room.state?.is_paused), [rooms]);
  const pausedRooms = useMemo(() => rooms.filter((room) => room.state?.is_paused), [rooms]);
  const allRows = useMemo(
    () => sortOperatorRows(operatorRowsForRooms([...activeRooms, ...pausedRooms], "all")),
    [activeRooms, pausedRooms],
  );
  const matchingEntryIds = useMemo(() => new Set(allRows.map((row) => row.entry.id)), [allRows]);
  const runAction = async (
    entry: QueueEntry,
    action: OperatorAction,
    roomId?: number,
  ): Promise<void> => {
    const key = `${action}-${entry.id}`;
    const compactTitle = t(
      (
        {
          "notify-enter": "toastNotifyEntry",
          "remind-waiting": "toastRemindTeam",
          "manual-call": "toastCallTeam",
          requeue: "toastRequeueTeam",
          absent: "toastMarkAbsent",
          top: "toastPrioritizeTeam",
        } as const
      )[action],
    );
    setBusy(key);
    try {
      if (action === "notify-enter") {
        await entryAction(entry.id, "notify-enter", undefined);
        toast.success(t("entranceNoticeSent"), { compactTitle: t("toastNotifyEntry") });
      } else if (action === "remind-waiting") {
        await entryAction(entry.id, "remind-waiting", undefined);
        toast.success(t("queueWaitingRoomReminderSent"), { compactTitle: t("toastRemindTeam") });
      } else if (action === "manual-call") {
        if (!roomId) return;
        const called = await manualCall.call({
          entryId: entry.id,
          team: entry.repo_name ?? t("repoNumber", { id: entry.repo_id }),
          targetStatus: "called",
          roomId,
          reason: "Queue operations: manually added to waiting room",
        });
        if (!called) return;
        toast.success(t("teamAddedWaiting"), { compactTitle: t("toastCallTeam") });
      } else if (action === "requeue") {
        if (entry.status === "waiting") {
          await moveQueueEntryToPosition(entry.id, 999_999, "Queue operations: sent to end");
        } else {
          await entryAction(entry.id, "requeue", {
            position: "bottom",
            reason: "Queue operations: sent to end",
          });
        }
        toast.success(t("teamRequeued"), { compactTitle: t("toastRequeueTeam") });
      } else if (action === "absent") {
        await entryAction(entry.id, "no-show", { reason: "Queue operations: absent" });
        toast.success(t("teamMarkedAbsent"), { compactTitle: t("toastMarkAbsent") });
      } else {
        await entryAction(entry.id, "move-top", { reason: "Queue operations: prioritised" });
        toast.success(t("teamMovedTop"), { compactTitle: t("toastPrioritizeTeam") });
      }
      onChanged();
    } catch (err) {
      showErrorToast(err, t("queueActionFailed"), { compactTitle });
    } finally {
      setBusy(null);
    }
  };

  const figures = [
    {
      id: "rooms",
      label: t("queueRoomsActiveOf", { active: activeRooms.length, total: rooms.length }),
    },
    {
      id: "door",
      label: t("judgingAtDoor"),
      value: rooms.reduce((n, room) => n + room.called.length, 0),
    },
    { id: "queue", label: t("judgingQueue"), value: queuedTeams(rooms) },
  ];

  const board = (shown: RoomView[]) => {
    const lanes = shown.filter((room) => room.has_called);
    const lines = shown.filter((room) => !room.has_called);
    const switching = (room: RoomView) => ({
      switching: busyRoomId === room.room.id,
      onSwitch: switchRoom,
    });
    return (
      <>
        {lanes.length > 0 && (
          <LaneGrid className="pt-2 md:grid-cols-2 xl:grid-cols-3">
            {lanes.map((room) => (
              <RoomLane
                key={room.room.id}
                room={room}
                matchingEntryIds={matchingEntryIds}
                canOperate={canOperate}
                busy={busy}
                onAction={runAction}
                t={t}
                {...switching(room)}
              />
            ))}
          </LaneGrid>
        )}
        {lines.length > 0 && (
          <div className={cn(lanes.length > 0 && "mt-(--space-within-section) border-t")}>
            <RowList>
              {lines.map((room) => (
                <RoomLine key={room.room.id} room={room} {...switching(room)} />
              ))}
            </RowList>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="flex flex-col gap-(--space-within-section)">
      <LiveBar connected={connected} hasConnected={hasConnected} action={toolbar}>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-(--space-within-section) gap-y-1 text-sm">
          {figures.map((figure) =>
            figure.value === undefined ? (
              <span key={figure.id} data-figure={figure.id} className="font-semibold tabular-nums">
                {figure.label}
              </span>
            ) : (
              <span
                key={figure.id}
                data-figure={figure.id}
                className="inline-flex items-baseline gap-(--space-related) whitespace-nowrap"
              >
                <span className="text-muted-foreground">{figure.label}</span>
                <span className="font-semibold tabular-nums">{figure.value}</span>
              </span>
            ),
          )}
        </div>
      </LiveBar>
      {above}
      {activeRooms.length > 0 && (
        <LaneSection title={t("roomStateActive")} count={activeRooms.length}>
          {board(activeRooms)}
        </LaneSection>
      )}
      {pausedRooms.length > 0 && (
        <LaneSection
          title={t("roomStatePaused")}
          count={pausedRooms.length}
          headingLevel={2}
          action={
            <LinkButton variant="outline" size="xs" href="/judging">
              {t("queueOpenJudgingDesk")}
            </LinkButton>
          }
        >
          {board(pausedRooms)}
        </LaneSection>
      )}
      {manualCall.question}
      {question}
    </div>
  );
}

type RoomSwitching = {
  switching: boolean;
  onSwitch: (room: { id: number; name: string }, isPaused: boolean) => void;
};

function useRoomTexts({ room, challenge }: RoomView) {
  const { language } = useLocale();
  return {
    name: resolveRoom(room, language).name,
    queueName: textForDisplay(challenge?.title ?? "", language),
  };
}

/** Whoever sees the rooms may do it: judges too, unlike the actions on a team. */
function RoomSwitchButton({ room, switching, onSwitch }: { room: RoomView } & RoomSwitching) {
  const { t } = useLocale();
  const { name } = useRoomTexts(room);
  const paused = Boolean(room.state?.is_paused);
  return (
    <Button
      variant="outline"
      size="xs"
      className="shrink-0"
      loading={switching}
      onClick={() => onSwitch({ id: room.room.id, name }, paused)}
    >
      {t(paused ? "resumeRoom" : "pauseRoom")}
    </Button>
  );
}

/** H29: a room that has not called anybody yet has nothing at its door to show. */
function RoomLine({ room, ...switching }: { room: RoomView } & RoomSwitching) {
  const { t } = useLocale();
  const { name, queueName } = useRoomTexts(room);
  return (
    <section data-room={room.room.id} aria-label={name}>
      <PageRow
        href={null}
        title={name}
        subtitle={queueName}
        trailing={
          room.next.length > 0 && (
            <span className="tabular-nums">
              {t("judgingPlanTeams", { count: room.next.length })}
            </span>
          )
        }
        actions={<RoomSwitchButton room={room} {...switching} />}
      />
    </section>
  );
}

/** Rooms start paused, so a never-opened room stays on the board (H35, #1675). */
function RoomLane({
  room,
  matchingEntryIds,
  canOperate,
  busy,
  onAction,
  t,
  ...switching
}: {
  room: RoomView;
  matchingEntryIds: Set<number>;
  canOperate: boolean;
  busy: string | null;
  onAction: (entry: QueueEntry, action: OperatorAction, roomId?: number) => Promise<void>;
  t: Translate;
} & RoomSwitching) {
  const { name, queueName: ownName } = useRoomTexts(room);
  const paused = Boolean(room.state?.is_paused);
  const called = room.called.filter((entry) => matchingEntryIds.has(entry.id));
  const queued = room.next.filter((entry) => matchingEntryIds.has(entry.id));
  const queueName = ownName || t("challengeFallback");

  return (
    <section data-slot="lane" data-room={room.room.id} aria-label={name}>
      <div>
        <div className="flex min-h-12 items-start justify-between gap-3">
          <div className="min-w-0">
            <HoverHint text={name} whenCut>
              <h3 className="truncate type-section-title">{name}</h3>
            </HoverHint>
            <HoverHint text={queueName} whenCut>
              <p className="truncate type-meta">{queueName}</p>
            </HoverHint>
          </div>
          <RoomSwitchButton room={room} {...switching} />
        </div>
        <LaneSection
          title={t("judgingAtDoor")}
          count={called.length}
          headingLevel={4}
          className="mt-2"
        >
          <LaneRows
            numbered
            entries={called}
            render={(entry) => (
              <CalledTeamActions
                entry={entry}
                room={room}
                canOperate={canOperate}
                busy={busy}
                onAction={onAction}
                t={t}
              />
            )}
          />
        </LaneSection>
      </div>
      <LaneSection title={t("nextInQueue")} count={queued.length} headingLevel={4}>
        <LaneRows
          numbered
          entries={queued}
          render={(entry) => (
            <QueueEntryMenu
              entry={entry}
              roomId={room.room.id}
              canOperate={canOperate}
              busy={busy}
              onAction={onAction}
              t={t}
              includeManualCall={!paused}
              includeNotify={false}
            />
          )}
        />
      </LaneSection>
    </section>
  );
}

function LaneRows({
  entries,
  numbered = false,
  render,
}: {
  entries: QueueEntry[];
  numbered?: boolean;
  render: (entry: QueueEntry) => React.ReactNode;
}) {
  const { t } = useLocale();
  if (entries.length === 0) {
    // As tall as one row of the list.
    return <EmptyLine className="py-4">{t("judgingNoTeams")}</EmptyLine>;
  }
  return (
    <ul className="divide-y divide-border">
      {entries.map((entry) => {
        const name = entry.repo_name ?? t("repoNumber", { id: entry.repo_id });
        return (
          <li key={entry.id} className="py-2.5">
            <div className="flex min-h-8 items-center justify-between gap-3">
              <HoverHint text={name} whenCut>
                <p className="min-w-0 truncate type-label">
                  {numbered && (
                    <span className="text-muted-foreground mr-2 tabular-nums">
                      {entry.position}
                    </span>
                  )}
                  {name}
                </p>
              </HoverHint>
              <div className="flex shrink-0 items-center gap-1">{render(entry)}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CalledTeamActions({
  entry,
  room,
  canOperate,
  busy,
  onAction,
  t,
}: {
  entry: QueueEntry;
  room: RoomView;
  canOperate: boolean;
  busy: string | null;
  onAction: (entry: QueueEntry, action: OperatorAction, roomId?: number) => Promise<void>;
  t: Translate;
}) {
  const reminding = busy === `remind-waiting-${entry.id}`;
  return (
    <>
      <Button
        variant="outline"
        size="xs"
        disabled={!canOperate || reminding}
        loading={reminding}
        onClick={() => void onAction(entry, "remind-waiting")}
      >
        {t("queueRemindWaiting")}
      </Button>
      <QueueEntryMenu
        entry={entry}
        roomId={room.room.id}
        canOperate={canOperate}
        busy={busy}
        onAction={onAction}
        t={t}
        includeManualCall={false}
        includeNotify
      />
    </>
  );
}

function QueueEntryMenu({
  entry,
  roomId,
  canOperate,
  busy,
  onAction,
  t,
  includeManualCall,
  includeNotify,
}: {
  entry: QueueEntry;
  roomId: number;
  canOperate: boolean;
  busy: string | null;
  onAction: (entry: QueueEntry, action: OperatorAction, roomId?: number) => Promise<void>;
  t: Translate;
  includeManualCall: boolean;
  includeNotify: boolean;
}) {
  const disabled = !canOperate || Boolean(busy?.endsWith(`-${entry.id}`));
  return (
    <MoreMenu variant="ghost" size="icon-xs" disabled={disabled}>
      {includeNotify && (
        <DropdownMenuItem onSelect={() => void onAction(entry, "notify-enter")}>
          <DoorOpenIcon aria-hidden="true" className="size-4" />
          {t("queueNotifyEntrance")}
        </DropdownMenuItem>
      )}
      {includeManualCall && (
        <DropdownMenuItem onSelect={() => void onAction(entry, "manual-call", roomId)}>
          <UsersIcon aria-hidden="true" className="size-4" />
          {t("queueManualAdd")}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={() => void onAction(entry, "top")}>
        <ArrowLineUpIcon aria-hidden="true" className="size-4" />
        {t("queuePrioritize")}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void onAction(entry, "requeue")}>
        <ArrowLineDownIcon aria-hidden="true" className="size-4" />
        {t("queueMoveToEnd")}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onSelect={() => void onAction(entry, "absent")}>
        <WarningIcon aria-hidden="true" className="size-4" />
        {t("toastMarkAbsent")}
      </DropdownMenuItem>
    </MoreMenu>
  );
}
