"use client";

// The room's live figures and its queue lane (H29-H35): the waiting room, the
// challenge queue and the per-entry actions. The workspace owns the data.

import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { ArrowLineDownIcon } from "@phosphor-icons/react/dist/csr/ArrowLineDown";
import { ArrowLineUpIcon } from "@phosphor-icons/react/dist/csr/ArrowLineUp";
import { DoorOpenIcon } from "@phosphor-icons/react/dist/csr/DoorOpen";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { ListNumbersIcon } from "@phosphor-icons/react/dist/csr/ListNumbers";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { Lane, LaneSection } from "@/components/common/live-bar";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useNow } from "@/hooks/use-now";
import { useLocale } from "@/lib/i18n";
import { hasWaitedTooLong } from "@/lib/judging-workspace";
import type { QueueEntry, QueueSearchResult, RoomPace, RoomView } from "@/lib/queue";
import { cn } from "@/lib/utils";
import { entryLabel } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { TeamSearch } from "./team-search";

/**
 * The desk's rail (H29-H34, H37): search, the teams at the door and the
 * challenge queue, each row with its own actions. No box around it.
 */
export function QueuePanel({
  view,
  pace,
  isPaused,
  roomOccupied,
  canOperate,
  canJudge,
  canAdmin,
  busy,
  query,
  results,
  searching,
  searchDisabled,
  onQuery,
  onManualCall,
  onEntryAction,
  onMoveToPosition,
  onAddTop,
  onAddWaiting,
  onReEnter,
  onOpenReview,
  onSaveQuota,
}: {
  view: RoomView;
  pace: RoomPace | null;
  /** H35: nobody is called while the room is paused. */
  isPaused: boolean;
  /** A team is in the room, so bringing in the next one is not the step at hand. */
  roomOccupied: boolean;
  canOperate: boolean;
  canJudge: boolean;
  canAdmin: boolean;
  busy: string | null;
  query: string;
  results: QueueSearchResult[];
  searching: boolean;
  searchDisabled: boolean;
  onQuery: (value: string) => void;
  onManualCall: (entry: QueueEntry, targetStatus: "called" | "in_room") => void;
  onEntryAction: EntryActionHandler;
  onMoveToPosition: (entry: QueueEntry, position: number) => void;
  onAddTop: (entry: QueueSearchResult) => void;
  onAddWaiting: (entry: QueueSearchResult) => void;
  onReEnter: (entry: QueueSearchResult, position: "top" | "bottom") => void;
  onOpenReview: (entry: QueueSearchResult) => void;
  /** Only passed to those who may change this room's waiting capacity. */
  onSaveQuota?: (quota: number) => Promise<void>;
}) {
  const { t } = useLocale();
  const now = useNow(30_000);
  const waitingEntries = view.next;
  const calledEntries = view.called;
  const blockedByEntry = new Map((view.crossRoomSkips ?? []).map((skip) => [skip.entryId, skip]));
  const trimmed = query.trim();
  const [searchOpen, setSearchOpen] = useState(trimmed !== "");
  const quota = view.state?.max_in_waiting_area;

  return (
    <Lane>
      <QueueList
        {...judgingAnchor(JUDGING_ANCHORS.waitingRoom)}
        title={t("judgingAtDoor")}
        count={quota ? `${calledEntries.length}/${quota}` : calledEntries.length}
        action={
          onSaveQuota && quota ? <DoorCapacity quota={quota} onSave={onSaveQuota} /> : undefined
        }
        entries={calledEntries}
        renderMeta={(entry) => {
          if (!entry.called_at) return null;
          const late = hasWaitedTooLong(
            entry.called_at,
            pace?.desiredMinutesPerTeam ?? null,
            pace?.calledTooLongThresholdMinutes ?? null,
          );
          const minutes = Math.max(0, Math.floor((now - Date.parse(entry.called_at)) / 60_000));
          return (
            <span className={cn(late && "text-warning")}>
              {t("judgingCalledAgo", { count: minutes })}
            </span>
          );
        }}
        renderTrailing={(entry) => (
          <CalledEntryActions
            inline
            // One primary on screen: the team first at the door.
            primary={!roomOccupied && entry.id === calledEntries[0]?.id}
            entry={entry}
            busy={busy}
            canJudge={canJudge}
            canOperate={canOperate}
            canAdmin={canAdmin}
            onEntryAction={onEntryAction}
            onMoveToPosition={onMoveToPosition}
          />
        )}
      />

      <QueueList
        {...judgingAnchor(JUDGING_ANCHORS.queue)}
        numbered
        title={t("judgingQueue")}
        count={waitingEntries.length}
        action={
          searchDisabled ? undefined : (
            <IconButton
              {...judgingAnchor(JUDGING_ANCHORS.search)}
              variant={searchOpen ? "secondary" : "ghost"}
              size="icon-xs"
              label={t("searchTeamsAria")}
              aria-expanded={searchOpen}
              aria-controls="judging-team-search-panel"
              onClick={() => setSearchOpen((open) => !open)}
            >
              <MagnifyingGlassIcon aria-hidden="true" />
            </IconButton>
          )
        }
        above={
          searchOpen && (
            <div id="judging-team-search-panel" className="pt-3">
              <TeamSearch
                query={query}
                results={results}
                searching={searching}
                trimmed={trimmed}
                busy={busy}
                canOperate={canOperate}
                canJudge={canJudge}
                onOpenReview={onOpenReview}
                onQuery={onQuery}
                onAddTop={onAddTop}
                onAddWaiting={onAddWaiting}
                onReEnter={onReEnter}
                onBringIn={(entry) => onManualCall(entry, "in_room")}
              />
            </div>
          )
        }
        entries={waitingEntries}
        renderMeta={(entry) => {
          const blocked = blockedByEntry.get(entry.id);
          if (!blocked) return null;
          return blocked.reason === "ineligible" ? t("projectIneligible") : t("judgingInOtherRoom");
        }}
        renderTrailing={(entry) => {
          const blocked = blockedByEntry.has(entry.id);
          const cannotAct = busy != null || (!canOperate && !canJudge);
          return (
            <>
              <Button
                {...judgingAnchor(JUDGING_ANCHORS.call, entry.id)}
                variant="outline"
                size="xs"
                // H35: a paused room calls nobody until it resumes.
                disabled={cannotAct || blocked || isPaused}
                title={isPaused ? t("roomIsPaused") : undefined}
                onClick={() => onManualCall(entry, "called")}
                loading={busy === `manual-${entry.id}`}
              >
                {t("call")}
              </Button>
              <WaitingEntryMenu
                entry={entry}
                busy={busy}
                disabled={cannotAct}
                onEntryAction={onEntryAction}
                onMoveToPosition={onMoveToPosition}
              />
            </>
          );
        }}
      />
    </Lane>
  );
}

export type EntryActionHandler = (
  entry: QueueEntry,
  action:
    | "notify-enter"
    | "remind-waiting"
    | "bring-in"
    | "requeue"
    | "no-show"
    | "skip"
    | "disqualify",
  body: Record<string, unknown> | undefined,
  label: string,
) => void;

/**
 * Actions for a team at the door: Notify / Bring in / a round "More" menu for the
 * rarer moves (requeue, no-show, disqualify), all in one row of buttons.
 */
export function CalledEntryActions({
  entry,
  busy,
  canJudge,
  canOperate,
  canAdmin,
  inline = false,
  primary = false,
  onEntryAction,
  onMoveToPosition,
}: {
  entry: QueueEntry;
  busy: string | null;
  canJudge: boolean;
  canOperate: boolean;
  canAdmin: boolean;
  /** Bring in and Notify as buttons; otherwise every action sits in the menu. */
  inline?: boolean;
  /** Bring in as the screen's one primary action. */
  primary?: boolean;
  onEntryAction: EntryActionHandler;
  onMoveToPosition: (entry: QueueEntry, position: number) => void;
}) {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState<"no-show" | "disqualify" | null>(null);
  const [positionOpen, setPositionOpen] = useState(false);
  const canModerate = !canJudge && !canOperate;

  const notify = () => onEntryAction(entry, "notify-enter", undefined, t("entranceNoticeSent"));
  const bringIn = () => onEntryAction(entry, "bring-in", undefined, t("teamBroughtInShort"));
  return (
    <div className="flex items-center gap-1">
      {inline && (
        <>
          <Button
            {...judgingAnchor(JUDGING_ANCHORS.bringIn, entry.id)}
            size="xs"
            variant={primary ? "default" : "outline"}
            disabled={busy != null || !canJudge}
            onClick={bringIn}
            loading={busy === `bring-in-${entry.id}`}
          >
            {t("bringIn")}
          </Button>
          <Button
            {...judgingAnchor(JUDGING_ANCHORS.notify, entry.id)}
            size="xs"
            variant="ghost"
            disabled={busy != null || canModerate}
            onClick={notify}
            loading={busy === `notify-enter-${entry.id}`}
          >
            {t("callIn")}
          </Button>
        </>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            {...(inline ? judgingAnchor(JUDGING_ANCHORS.entryMenu, entry.id) : {})}
            label={t("moreActions")}
            variant="ghost"
            size="icon-xs"
            disabled={busy != null || canModerate}
          >
            <DotsThreeIcon aria-hidden="true" weight="bold" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!inline && (
            <>
              <DropdownMenuItem disabled={!canJudge} onSelect={bringIn}>
                <DoorOpenIcon aria-hidden="true" className="size-4" />
                {t("bringIn")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={notify}>
                <PaperPlaneTiltIcon aria-hidden="true" className="size-4" />
                {t("callIn")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem
            disabled={!canOperate}
            onSelect={() =>
              onEntryAction(entry, "remind-waiting", undefined, t("queueWaitingRoomReminderSent"))
            }
          >
            <ArrowCounterClockwiseIcon aria-hidden="true" className="size-4" />
            {t("queueRemindWaiting")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() =>
              onEntryAction(
                entry,
                "requeue",
                { position: "top", reason: "Returned to top of queue" },
                t("teamReturnedQueue"),
              )
            }
          >
            <ArrowLineUpIcon aria-hidden="true" className="size-4" />
            {t("requeueTop")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              onEntryAction(
                entry,
                "requeue",
                { position: "bottom", reason: "Returned from waiting room" },
                t("teamReturnedQueue"),
              )
            }
          >
            <ArrowCounterClockwiseIcon aria-hidden="true" className="size-4" />
            {t("requeueBottom")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setPositionOpen(true)}>
            <ListNumbersIcon aria-hidden="true" className="size-4" />
            {t("queueMoveToPosition")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirming("no-show")}>
            <WarningIcon aria-hidden="true" className="size-4" />
            {t("noShow")}
          </DropdownMenuItem>
          {canAdmin && (
            <DropdownMenuItem variant="destructive" onClick={() => setConfirming("disqualify")}>
              {t("disqualify")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <MoveToPositionDialog
        entry={entry}
        open={positionOpen}
        onOpenChange={setPositionOpen}
        busy={busy}
        disabled={canModerate}
        onMove={onMoveToPosition}
      />
      <AlertModal
        open={confirming === "no-show"}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t("confirmNoShowTitle")}
        description={t("confirmNoShowDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("noShow")}
        destructive
        autoClose
        onConfirm={() =>
          onEntryAction(entry, "no-show", { reason: "No show" }, t("noShowRecorded"))
        }
      />
      {canAdmin && (
        <AlertModal
          open={confirming === "disqualify"}
          onOpenChange={(open) => !open && setConfirming(null)}
          title={t("confirmDisqualifyTitle")}
          description={t("confirmDisqualifyDescription")}
          cancelLabel={t("cancel")}
          confirmLabel={t("disqualify")}
          destructive
          autoClose
          onConfirm={() =>
            onEntryAction(
              entry,
              "disqualify",
              { reason: "Repeated no-show" },
              t("teamDisqualified"),
            )
          }
        />
      )}
    </div>
  );
}

function DoorCapacity({
  quota,
  onSave,
}: {
  quota: number;
  onSave: (quota: number) => Promise<void>;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(quota));
  const next = Number(value);
  const valid = Number.isSafeInteger(next) && next >= 1;
  return (
    <Popover
      open={open}
      onOpenChange={(opening) => {
        setOpen(opening);
        if (opening) setValue(String(quota));
      }}
    >
      <PopoverTrigger asChild>
        <IconButton variant="ghost" size="icon-xs" label={t("roomCapacityEdit")}>
          <PencilSimpleIcon aria-hidden="true" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 space-y-3">
        <Label htmlFor="room-capacity">{t("roomCapacityEdit")}</Label>
        <Input
          id="room-capacity"
          type="number"
          min={1}
          step={1}
          inputMode="numeric"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={!valid}
        />
        <div className="flex justify-end">
          <Button
            disabled={!valid || next === quota}
            onClick={async () => {
              await onSave(next);
              setOpen(false);
            }}
          >
            {t("save")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function QueueList({
  title,
  count,
  action,
  above,
  entries,
  numbered = false,
  renderMeta,
  renderTrailing,
  ...anchor
}: {
  title: string;
  count: React.ReactNode;
  /** One control at the heading's end, such as the search toggle. */
  action?: React.ReactNode;
  /** Rendered between the heading and the rows, such as an open search. */
  above?: React.ReactNode;
  entries: QueueEntry[];
  /** Prefix each team with its place in the queue. */
  numbered?: boolean;
  /** One muted line under the team. */
  renderMeta?: (entry: QueueEntry) => React.ReactNode;
  /** Actions at the row's end. */
  renderTrailing?: (entry: QueueEntry) => React.ReactNode;
  "data-judging-anchor"?: string;
}) {
  const { t } = useLocale();
  return (
    <LaneSection {...anchor} title={title} count={count} action={action}>
      {above}
      {entries.length === 0 ? (
        <EmptyState inline art={numbered ? "list" : "hand"} title={t("judgingNoTeams")} />
      ) : (
        <ul className="divide-y divide-border/60">
          {entries.map((entry, index) => {
            const meta = renderMeta?.(entry);
            return (
              <li key={entry.id} className="py-2.5">
                <div className="flex min-h-8 items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate type-label">
                      {numbered && (
                        <span className="text-muted-foreground mr-2 tabular-nums">
                          {entry.position ?? index + 1}
                        </span>
                      )}
                      {entryLabel(entry, t)}
                    </p>
                    {meta && <p className="text-muted-foreground text-xs tabular-nums">{meta}</p>}
                  </div>
                  {renderTrailing && (
                    <div className="flex shrink-0 items-center gap-1">{renderTrailing(entry)}</div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </LaneSection>
  );
}

/** H30: a team's next place in the queue, typed as a number. */
function MoveToPositionDialog({
  entry,
  open,
  onOpenChange,
  busy,
  disabled,
  onMove,
}: {
  entry: QueueEntry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: string | null;
  disabled: boolean;
  onMove: (entry: QueueEntry, position: number) => void;
}) {
  const { t } = useLocale();
  const [position, setPosition] = useState(String(entry.position ?? 1));
  const requested = Number(position);
  const valid = Number.isInteger(requested) && requested >= 1;
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (next) setPosition(String(entry.position ?? 1));
        onOpenChange(next);
      }}
      title={t("queueMoveToPosition")}
      description={t("queueMoveToPositionDescription")}
      icon={ListNumbersIcon}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button
            disabled={busy != null || disabled || !valid}
            loading={busy === `move-position-${entry.id}`}
            onClick={() => {
              onMove(entry, requested);
              onOpenChange(false);
            }}
          >
            {t("queueMoveToPosition")}
          </Button>
        </>
      }
    >
      <div className="space-y-2 py-1">
        <Label htmlFor={`queue-position-${entry.id}`}>{t("position")}</Label>
        <Input
          id={`queue-position-${entry.id}`}
          type="number"
          min={1}
          step={1}
          value={position}
          onChange={(event) => setPosition(event.target.value)}
        />
      </div>
    </Modal>
  );
}

/** H30: a waiting team's one action is Call; reordering it sits in the menu. */
function WaitingEntryMenu({
  entry,
  busy,
  disabled,
  onEntryAction,
  onMoveToPosition,
}: {
  entry: QueueEntry;
  busy: string | null;
  disabled: boolean;
  onEntryAction: EntryActionHandler;
  onMoveToPosition: (entry: QueueEntry, position: number) => void;
}) {
  const { t } = useLocale();
  const [positionOpen, setPositionOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            {...judgingAnchor(JUDGING_ANCHORS.skip, entry.id)}
            label={t("moreActions")}
            variant="ghost"
            size="icon-xs"
            disabled={disabled}
          >
            <DotsThreeIcon aria-hidden="true" weight="bold" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onSelect={() =>
              onEntryAction(entry, "skip", { reason: "Skipped by operator" }, t("teamSkipped"))
            }
          >
            <ArrowLineDownIcon aria-hidden="true" className="size-4" />
            {t("queueMoveToEnd")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setPositionOpen(true)}>
            <ListNumbersIcon aria-hidden="true" className="size-4" />
            {t("queueMoveToPosition")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <MoveToPositionDialog
        entry={entry}
        open={positionOpen}
        onOpenChange={setPositionOpen}
        busy={busy}
        disabled={disabled}
        onMove={onMoveToPosition}
      />
    </>
  );
}
