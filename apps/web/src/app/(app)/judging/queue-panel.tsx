"use client";

// H29-H35

import { restMinutesLeft } from "@hackos/shared/queue-ladder";
import { ArrowLineDownIcon } from "@phosphor-icons/react/dist/csr/ArrowLineDown";
import { ArrowLineUpIcon } from "@phosphor-icons/react/dist/csr/ArrowLineUp";
import { BellIcon } from "@phosphor-icons/react/dist/csr/Bell";
import { DoorOpenIcon } from "@phosphor-icons/react/dist/csr/DoorOpen";
import { ListNumbersIcon } from "@phosphor-icons/react/dist/csr/ListNumbers";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import type { EmptyArtKind } from "@/components/common/empty-art";
import { EmptyState } from "@/components/common/empty-state";
import { Lane, LaneSection } from "@/components/common/live-bar";
import { Modal } from "@/components/common/modal";
import { MoreMenu } from "@/components/common/more-menu";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useNow } from "@/hooks/use-now";
import { formatEventClock } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { hasWaitedTooLong } from "@/lib/judging-workspace";
import {
  type EvaluatedEntry,
  minMovePosition,
  type QueueEntry,
  type QueueSearchResult,
  type RoomPace,
  type RoomView,
} from "@/lib/queue";
import { cn } from "@/lib/utils";
import { entryLabel } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { TeamSearch } from "./team-search";

/** H29-H34, H37 */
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
  /** H35 */
  isPaused: boolean;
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
  onOpenReview: (entry: QueueEntry) => void;
  /** Absent for those who may not change the room's capacity. */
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
        emptyArt="queueGoToDoor"
        count={quota !== undefined ? `${calledEntries.length}/${quota}` : calledEntries.length}
        action={
          onSaveQuota && quota !== undefined ? (
            <DoorCapacity quota={quota} onSave={onSaveQuota} />
          ) : undefined
        }
        numbered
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
            primary={!roomOccupied && entry.id === calledEntries[0]?.id}
            entry={entry}
            busy={busy}
            canJudge={canJudge}
            canOperate={canOperate}
            canAdmin={canAdmin}
            minPosition={minMovePosition(entry, view.firstWaitingPosition)}
            onEntryAction={onEntryAction}
            onMoveToPosition={onMoveToPosition}
          />
        )}
      />

      <EvaluatedTeams
        entries={view.evaluated ?? []}
        busy={busy}
        canJudge={canJudge}
        canCall={(canOperate || canJudge) && !isPaused}
        onOpen={onOpenReview}
        onCallBack={(entry) => onManualCall(entry, "called")}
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
              variant="ghost"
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
                onCallBack={(entry) => onManualCall(entry, "called")}
                isPaused={isPaused}
              />
            </div>
          )
        }
        entries={waitingEntries}
        renderMeta={(entry) => {
          const blocked = blockedByEntry.get(entry.id);
          const rest = restMinutesLeft(entry, now);
          if (!blocked) return rest > 0 ? t("teamRestingMinutes", { count: rest }) : null;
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
                // H35
                disabled={cannotAct || blocked || isPaused}
                onClick={() => onManualCall(entry, "called")}
                loading={busy === `manual-${entry.id}`}
              >
                {t("call")}
              </Button>
              <WaitingEntryMenu
                entry={entry}
                busy={busy}
                disabled={cannotAct}
                minPosition={minMovePosition(entry, view.firstWaitingPosition)}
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

const EVALUATED_SHOWN = 3;

/** H36, H37: the ones still to submit come first, so an ended presentation is never lost. */
function EvaluatedTeams({
  entries,
  busy,
  canJudge,
  canCall,
  onOpen,
  onCallBack,
}: {
  entries: EvaluatedEntry[];
  busy: string | null;
  canJudge: boolean;
  canCall: boolean;
  onOpen: (entry: QueueEntry) => void;
  onCallBack: (entry: QueueEntry) => void;
}) {
  const { t } = useLocale();
  const [all, setAll] = useState(false);
  if (entries.length === 0) return null;
  return (
    <QueueList
      {...judgingAnchor(JUDGING_ANCHORS.evaluated)}
      title={t("evaluationFilterEvaluated")}
      count={entries.length}
      action={
        entries.length > EVALUATED_SHOWN ? (
          <Button variant="ghost" size="xs" aria-expanded={all} onClick={() => setAll(!all)}>
            {t(all ? "showLess" : "showMore")}
          </Button>
        ) : undefined
      }
      entries={all ? entries : entries.slice(0, EVALUATED_SHOWN)}
      renderMeta={(entry) =>
        entry.review_status === "submitted" ? (
          entry.completed_at && formatEventClock(entry.completed_at)
        ) : (
          <span className="text-warning">{t("evaluationNotSubmitted")}</span>
        )
      }
      renderTrailing={(entry) => (
        <>
          <Button
            {...judgingAnchor(JUDGING_ANCHORS.openEvaluated, entry.id)}
            variant="outline"
            size="xs"
            disabled={busy != null || !canJudge}
            onClick={() => onOpen(entry)}
          >
            {t("open")}
          </Button>
          <Button
            {...judgingAnchor(JUDGING_ANCHORS.callBack, entry.id)}
            variant="ghost"
            size="xs"
            disabled={busy != null || !canCall}
            loading={busy === `manual-${entry.id}`}
            onClick={() => onCallBack(entry)}
          >
            {t("callTeamBack")}
          </Button>
        </>
      )}
    />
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

export function CalledEntryActions({
  entry,
  busy,
  canJudge,
  canOperate,
  canAdmin,
  inline = false,
  primary = false,
  minPosition,
  onEntryAction,
  onMoveToPosition,
}: {
  entry: QueueEntry;
  busy: string | null;
  canJudge: boolean;
  canOperate: boolean;
  canAdmin: boolean;
  inline?: boolean;
  primary?: boolean;
  minPosition: number;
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
      <MoreMenu
        {...(inline ? judgingAnchor(JUDGING_ANCHORS.entryMenu, entry.id) : {})}
        variant="ghost"
        size="icon-xs"
        disabled={busy != null || canModerate}
      >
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
          <BellIcon aria-hidden="true" className="size-4" />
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
          <ArrowLineDownIcon aria-hidden="true" className="size-4" />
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
            <ProhibitIcon aria-hidden="true" className="size-4" />
            {t("disqualify")}
          </DropdownMenuItem>
        )}
      </MoreMenu>
      <MoveToPositionDialog
        entry={entry}
        open={positionOpen}
        onOpenChange={setPositionOpen}
        busy={busy}
        disabled={canModerate}
        minPosition={minPosition}
        onMove={onMoveToPosition}
      />
      <AlertModal
        open={confirming === "no-show"}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t("confirmNoShowTitle", { team: entryLabel(entry, t) })}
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
          title={t("confirmDisqualifyTitle", { team: entryLabel(entry, t) })}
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
  const valid = /^\d+$/.test(value) && Number.isSafeInteger(next);
  return (
    <Popover
      open={open}
      onOpenChange={(opening) => {
        setOpen(opening);
        if (opening) setValue(String(quota));
      }}
    >
      <PopoverTrigger asChild>
        <IconButton variant="ghost" size="icon-xs" label={t("roomCapacityChange")}>
          <PencilSimpleIcon aria-hidden="true" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={t("roomCapacityChange")} className="w-56 space-y-3">
        <Label htmlFor="room-capacity" required>
          {t("waitingRoomCapacity")}
        </Label>
        <Input
          id="room-capacity"
          aria-required
          type="number"
          min={0}
          step={1}
          inputMode="numeric"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={!valid}
          aria-describedby={valid ? undefined : "room-capacity-error"}
        />
        {!valid && <FieldError id="room-capacity-error">{t("wholeNumberFromZero")}</FieldError>}
        <div className="flex justify-end">
          <Button
            disabled={valid && next === quota}
            onClick={async () => {
              if (!valid) {
                document.getElementById("room-capacity")?.focus();
                return;
              }
              await onSave(next);
              setOpen(false);
            }}
          >
            {t("saveChanges")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function QueueList<Entry extends QueueEntry>({
  title,
  count,
  action,
  above,
  entries,
  numbered = false,
  emptyArt = "queue",
  renderMeta,
  renderTrailing,
  ...anchor
}: {
  title: string;
  count: React.ReactNode;
  action?: React.ReactNode;
  above?: React.ReactNode;
  entries: Entry[];
  numbered?: boolean;
  emptyArt?: EmptyArtKind;
  renderMeta?: (entry: Entry) => React.ReactNode;
  renderTrailing?: (entry: Entry) => React.ReactNode;
  "data-judging-anchor"?: string;
}) {
  const { t } = useLocale();
  return (
    <LaneSection {...anchor} title={title} count={count} action={action}>
      {above}
      {entries.length === 0 ? (
        <EmptyState inline art={emptyArt} title={t("judgingNoTeams")} />
      ) : (
        <ul className="divide-y divide-border">
          {entries.map((entry) => {
            const meta = renderMeta?.(entry);
            return (
              <li key={entry.id} className="py-2.5">
                <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
                  <div className="min-w-0 flex-1 basis-22">
                    <p className="truncate type-label">
                      {numbered && (
                        <span className="text-muted-foreground mr-2 tabular-nums">
                          {entry.position}
                        </span>
                      )}
                      {entryLabel(entry, t)}
                    </p>
                    {meta && <p className="type-meta tabular-nums">{meta}</p>}
                  </div>
                  {renderTrailing && (
                    <div className="ms-auto flex shrink-0 items-center gap-1">
                      {renderTrailing(entry)}
                    </div>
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

/** H30 */
function MoveToPositionDialog({
  entry,
  open,
  onOpenChange,
  busy,
  disabled,
  minPosition,
  onMove,
}: {
  entry: QueueEntry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: string | null;
  disabled: boolean;
  minPosition: number;
  onMove: (entry: QueueEntry, position: number) => void;
}) {
  const { t } = useLocale();
  const initial = String(Math.max(entry.position ?? 1, minPosition));
  const [position, setPosition] = useState(initial);
  const requested = Number(position);
  const valid = Number.isInteger(requested) && requested >= minPosition;
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (next) setPosition(initial);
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
            disabled={busy != null || disabled}
            loading={busy === `move-position-${entry.id}`}
            onClick={() => {
              if (!valid) {
                document.getElementById(`queue-position-${entry.id}`)?.focus();
                return;
              }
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
        <Label htmlFor={`queue-position-${entry.id}`} required>
          {t("position")}
        </Label>
        <Input
          id={`queue-position-${entry.id}`}
          aria-required
          type="number"
          min={minPosition}
          step={1}
          value={position}
          onChange={(event) => setPosition(event.target.value)}
          aria-invalid={!valid}
          aria-describedby={valid ? undefined : `queue-position-${entry.id}-error`}
        />
        {!valid && (
          <FieldError id={`queue-position-${entry.id}-error`}>
            {t("queuePositionFrom", { min: minPosition })}
          </FieldError>
        )}
      </div>
    </Modal>
  );
}

/** H30 */
function WaitingEntryMenu({
  entry,
  busy,
  disabled,
  minPosition,
  onEntryAction,
  onMoveToPosition,
}: {
  entry: QueueEntry;
  busy: string | null;
  disabled: boolean;
  minPosition: number;
  onEntryAction: EntryActionHandler;
  onMoveToPosition: (entry: QueueEntry, position: number) => void;
}) {
  const { t } = useLocale();
  const [positionOpen, setPositionOpen] = useState(false);
  return (
    <>
      <MoreMenu
        {...judgingAnchor(JUDGING_ANCHORS.skip, entry.id)}
        variant="ghost"
        size="icon-xs"
        disabled={disabled}
      >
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
      </MoreMenu>
      <MoveToPositionDialog
        entry={entry}
        open={positionOpen}
        onOpenChange={setPositionOpen}
        busy={busy}
        disabled={disabled}
        minPosition={minPosition}
        onMove={onMoveToPosition}
      />
    </>
  );
}
