"use client";

import { DoorOpenIcon } from "@phosphor-icons/react/dist/csr/DoorOpen";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { ListBulletsIcon } from "@phosphor-icons/react/dist/csr/ListBullets";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import Link from "next/link";
import { useMemo, useState } from "react";
import { IconButton } from "@/components/common/icon-button";
import { Lane, LaneSection, LiveBar } from "@/components/common/live-bar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { textForDisplay } from "@/lib/challenges";
import { type Translate, useLocale } from "@/lib/i18n";
import { entryAction, moveQueueEntryToPosition, type QueueEntry, type RoomView } from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";
import { operatorRowsForRooms, queuedTeams, sortOperatorRows } from "./operator-console-model";

type OperatorAction =
  | "notify-enter"
  | "remind-waiting"
  | "manual-call"
  | "requeue"
  | "absent"
  | "top";

/**
 * The operator's default view is room-first. Normal communication stays
 * visible on the team row; exceptional queue changes stay in the overflow
 * menu so the room board remains easy to scan.
 */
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
  /** The console's own controls at the live bar's end: search, arrival hints. */
  toolbar?: React.ReactNode;
  /** Rendered between the live bar and the lanes, such as an open search. */
  above?: React.ReactNode;
  onChanged: () => void;
}) {
  const { t } = useLocale();
  const [busy, setBusy] = useState<string | null>(null);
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
        await entryAction(entry.id, "manual-call", {
          targetStatus: "called",
          roomId,
          reason: "Queue operations: manually added to waiting room",
        });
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

  return (
    <div className="flex flex-col gap-(--page-section-gap)">
      <LiveBar
        className="flex-wrap"
        connected={connected}
        hasConnected={hasConnected}
        action={toolbar}
      >
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-(--page-section-gap) gap-y-1 text-sm">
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
          <div className="grid gap-x-(--page-section-gap) gap-y-(--page-section-gap) pt-2 md:grid-cols-2 xl:grid-cols-3">
            {activeRooms.map((room) => (
              <RoomLane
                key={room.room.id}
                room={room}
                matchingEntryIds={matchingEntryIds}
                canOperate={canOperate}
                busy={busy}
                onAction={runAction}
                t={t}
              />
            ))}
          </div>
        </LaneSection>
      )}
      {pausedRooms.length > 0 && (
        <LaneSection
          title={t("roomStatePaused")}
          count={pausedRooms.length}
          headingLevel={2}
          action={
            <Button variant="outline" size="xs" asChild>
              <Link href="/judging">{t("queueOpenJudgingDesk")}</Link>
            </Button>
          }
        >
          <div className="grid gap-x-(--page-section-gap) gap-y-(--page-section-gap) pt-2 md:grid-cols-2 xl:grid-cols-3">
            {pausedRooms.map((room) => (
              <RoomLane
                key={room.room.id}
                room={room}
                matchingEntryIds={matchingEntryIds}
                canOperate={canOperate}
                busy={busy}
                onAction={runAction}
                t={t}
              />
            ))}
          </div>
        </LaneSection>
      )}
    </div>
  );
}

/**
 * One room as a T6 lane: its door, then its queue. Rooms start paused, so a
 * room never opened stays on the board beside the active ones (H35, #1675).
 */
function RoomLane({
  room,
  matchingEntryIds,
  canOperate,
  busy,
  onAction,
  t,
}: {
  room: RoomView;
  matchingEntryIds: Set<number>;
  canOperate: boolean;
  busy: string | null;
  onAction: (entry: QueueEntry, action: OperatorAction, roomId?: number) => Promise<void>;
  t: Translate;
}) {
  const { language } = useLocale();
  const paused = Boolean(room.state?.is_paused);
  const called = room.called.filter((entry) => matchingEntryIds.has(entry.id));
  const queued = room.next.filter((entry) => matchingEntryIds.has(entry.id));
  const queueName = textForDisplay(room.challenge?.title ?? "", language) || t("challengeFallback");

  return (
    <section data-room={room.room.id} aria-label={room.room.name} className="min-w-0">
      <div className="flex min-h-12 items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base leading-6 font-semibold" title={room.room.name}>
            {room.room.name}
          </h3>
          <p className="text-muted-foreground truncate text-meta leading-5" title={queueName}>
            {queueName}
          </p>
        </div>
      </div>
      <Lane className="mt-2">
        <LaneSection title={t("judgingAtDoor")} count={called.length} headingLevel={4}>
          <LaneRows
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
      </Lane>
    </section>
  );
}

/** The rows of a lane section, as on the judging desk: one line per team, actions at the end. */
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
    return <p className="text-muted-foreground py-3 text-sm">{t("judgingNoTeams")}</p>;
  }
  return (
    <ul className="divide-y divide-border/60">
      {entries.map((entry, index) => {
        const name = entry.repo_name ?? t("repoNumber", { id: entry.repo_id });
        return (
          <li key={entry.id} className="py-2.5">
            <div className="flex min-h-8 items-center justify-between gap-3">
              <p className="min-w-0 truncate type-label" title={name}>
                {numbered && (
                  <span className="text-muted-foreground mr-2 tabular-nums">
                    {entry.position ?? index + 1}
                  </span>
                )}
                {name}
              </p>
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
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton variant="ghost" size="icon-xs" disabled={disabled} label={t("moreActions")}>
          <DotsThreeIcon aria-hidden="true" weight="bold" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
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
          <ListBulletsIcon aria-hidden="true" className="size-4 rotate-180" />
          {t("queuePrioritize")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void onAction(entry, "requeue")}>
          <ListBulletsIcon aria-hidden="true" className="size-4" />
          {t("queueMoveToEnd")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => void onAction(entry, "absent")}>
          {t("absent")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
