"use client";

import { BellRingingIcon } from "@phosphor-icons/react/dist/csr/BellRinging";
import { DoorOpenIcon } from "@phosphor-icons/react/dist/csr/DoorOpen";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { ListBulletsIcon } from "@phosphor-icons/react/dist/csr/ListBullets";
import { PauseIcon } from "@phosphor-icons/react/dist/csr/Pause";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import Link from "next/link";
import { useMemo, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Surface } from "@/components/ui/surface";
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
  onChanged,
}: {
  rooms: RoomView[];
  canOperate: boolean;
  onChanged: () => void;
}) {
  const { t } = useLocale();
  const [busy, setBusy] = useState<string | null>(null);
  const activeRooms = useMemo(() => rooms.filter((room) => !room.state?.is_paused), [rooms]);
  const pausedRooms = useMemo(() => rooms.filter((room) => room.state?.is_paused), [rooms]);
  const allRows = useMemo(
    () => sortOperatorRows(operatorRowsForRooms(activeRooms, "all")),
    [activeRooms],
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

  return (
    <div className="space-y-5">
      {activeRooms.length === 0 ? (
        <EmptyState
          title={t("queueAllRoomsPaused")}
          description={t("queueTeamsInQueue", { count: queuedTeams(rooms) })}
          action={
            <Button asChild>
              <Link href="/judging">{t("queueGoToRooms")}</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-3">
            {activeRooms.map((room) => (
              <RoomOperatorCard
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
          {pausedRooms.length > 0 && <PausedRoomsLine rooms={pausedRooms} />}
        </>
      )}
    </div>
  );
}

/** Rooms start paused, so one never opened must stay visible beside the active ones (H35, #1675). */
function PausedRoomsLine({ rooms }: { rooms: RoomView[] }) {
  const { t, language } = useLocale();
  const names = new Intl.ListFormat(language, { type: "conjunction" }).format(
    rooms.map((room) => room.room.name),
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-control border px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <PauseIcon aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
        <p className="flex min-w-0 flex-wrap gap-x-3 text-sm">
          <span className="font-medium">{t("queuePausedRoomNames", { rooms: names })}</span>
          <span className="text-muted-foreground">
            {t("queueTeamsInQueue", { count: queuedTeams(rooms) })}
          </span>
        </p>
      </div>
      <Button variant="outline" size="sm" asChild>
        <Link href="/judging">{t("queueGoToRooms")}</Link>
      </Button>
    </div>
  );
}

function RoomOperatorCard({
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
  const called = room.called.filter((entry) => matchingEntryIds.has(entry.id));
  const next = room.next.find((entry) => matchingEntryIds.has(entry.id));
  const queueName = textForDisplay(room.challenge?.title ?? "", language) || t("challengeFallback");

  return (
    <Surface padding="none" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-4 sm:px-5 sm:pt-5">
        <h2 className="type-section-title flex min-w-0 items-center gap-2 wrap-break-word">
          <DoorOpenIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          {room.room.name}
        </h2>
        <span className="text-muted-foreground text-sm font-medium">{queueName}</span>
      </div>
      <div className="border-b px-4 py-3.5 sm:px-5">
        <h3 className="type-subheading mb-3">{t("queueWaitingRoomTeams")}</h3>
        {called.length > 0 ? (
          <div className="space-y-2">
            {called.map((entry, index) => (
              <CalledTeamRow
                key={entry.id}
                entry={entry}
                number={index + 1}
                room={room}
                canOperate={canOperate}
                busy={busy}
                onAction={onAction}
                t={t}
              />
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground rounded-control bg-muted/40 px-3 py-3 text-sm">
            {t("queueNoWaitingRoomTeams")}
          </p>
        )}
      </div>

      <div className="px-4 py-3.5 sm:px-5">
        <h3 className="type-subheading mb-3">{t("queueNextTeams")}</h3>
        {next ? (
          <div className="rounded-control border">
            <WaitingTeamRow
              entry={next}
              room={room}
              canOperate={canOperate}
              busy={busy}
              onAction={onAction}
              t={t}
            />
          </div>
        ) : (
          <p className="text-muted-foreground rounded-control border px-3 py-3 text-sm">
            {t("noWaitingTeam")}
          </p>
        )}
      </div>
    </Surface>
  );
}

function CalledTeamRow({
  entry,
  number,
  room,
  canOperate,
  busy,
  onAction,
  t,
}: {
  entry: QueueEntry;
  number: number;
  room: RoomView;
  canOperate: boolean;
  busy: string | null;
  onAction: (entry: QueueEntry, action: OperatorAction, roomId?: number) => Promise<void>;
  t: Translate;
}) {
  const name = entry.repo_name ?? t("repoNumber", { id: entry.repo_id });
  const busyAction = (action: OperatorAction) => busy === `${action}-${entry.id}`;
  return (
    <div className="relative rounded-control border bg-background px-3 py-3">
      <div className="flex min-w-0 items-start gap-3 pr-8">
        <span className="text-muted-foreground w-5 shrink-0 pt-0.5 text-right text-sm tabular-nums">
          {number}
        </span>
        <div className="min-w-0 flex-1">
          <p className="min-w-0 truncate text-sm font-medium" title={name}>
            {name}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="xs"
              disabled={!canOperate || busyAction("remind-waiting")}
              loading={busyAction("remind-waiting")}
              onClick={() => void onAction(entry, "remind-waiting")}
            >
              <BellRingingIcon aria-hidden="true" className="size-3.5" />
              {t("queueRemindWaiting")}
            </Button>
          </div>
        </div>
      </div>
      <div className="absolute top-3 right-3">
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
      </div>
    </div>
  );
}

function WaitingTeamRow({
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
  const name = entry.repo_name ?? t("repoNumber", { id: entry.repo_id });
  return (
    <div className="relative px-3 py-2.5">
      <p className="min-w-0 truncate pr-8 text-sm" title={name}>
        {name}
      </p>
      <div className="absolute top-2.5 right-3">
        <QueueEntryMenu
          entry={entry}
          roomId={room.room.id}
          canOperate={canOperate}
          busy={busy}
          onAction={onAction}
          t={t}
          includeManualCall
          includeNotify={false}
        />
      </div>
    </div>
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
        <Button variant="outline" size="icon-xs" disabled={disabled} aria-label={t("moreActions")}>
          <DotsThreeIcon aria-hidden="true" className="size-3.5" />
        </Button>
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
