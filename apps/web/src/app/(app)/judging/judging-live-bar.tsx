"use client";

// The judging desk's chrome (H29, H35, H39, H40): the room as a quiet select on
// the title row, the room state with its one action, the rarer actions in one
// menu, and the live figures pinned under the title. The figures stay visible
// in View project, so the numbers never leave the screen.

import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { IconButton } from "@/components/common/icon-button";
import { ConnectionIndicator, LiveBar } from "@/components/common/live-bar";
import { StatusBadge } from "@/components/common/status-badge";
import { TrackTiming } from "@/components/projects/track-timing";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useNow } from "@/hooks/use-now";
import { formatEventClock } from "@/lib/datetime";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { type JudgingDemoForm, judgingDemoHref } from "@/lib/judging-demo-form";
import { type ChallengeProgress, exportUrls, type Room, type RoomPace } from "@/lib/queue";
import { cn } from "@/lib/utils";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { useJudgingSource } from "./judging-source";

const roomLabel = (room: Room) =>
  room.queue_name ? `${room.name}, ${room.queue_name}` : room.name;

/** The room on screen, as a quiet select beside the title. */
export function JudgingRoomSelect({
  rooms,
  activeRoomId,
  roomsLoading,
  onSelectRoom,
}: {
  rooms: Room[];
  activeRoomId: number | null;
  roomsLoading: boolean;
  onSelectRoom: (roomId: number) => void;
}) {
  const { t } = useLocale();
  const active = rooms.find((room) => room.id === activeRoomId);
  const activeLabel = active && roomLabel(active);
  return (
    <div {...judgingAnchor(JUDGING_ANCHORS.room)} className="min-w-0 max-w-full">
      <Select
        value={activeRoomId ? String(activeRoomId) : ""}
        onValueChange={(value) => onSelectRoom(Number(value))}
        disabled={roomsLoading || rooms.length === 0}
      >
        <SelectTrigger
          id="queue-room"
          aria-label={t("roomLabel")}
          title={activeLabel}
          className="text-muted-foreground hover:text-foreground max-w-[min(20rem,100%)] border-transparent bg-transparent shadow-none *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate"
        >
          <SelectValue placeholder={t("selectRoomPlaceholder")} />
        </SelectTrigger>
        <SelectContent>
          {rooms.map((room) => (
            <SelectItem key={room.id} value={String(room.id)}>
              {roomLabel(room)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Demo mode and the room's pause/resume action stay visible; exports and view
 * preferences are secondary (H35, H40).
 */
export function JudgingHeaderActions({
  hasRoom,
  isPaused,
  canPause,
  canJudge,
  canExport,
  challengeId,
  judgingForm,
  focusMode,
  onFocusModeChange,
  windowOnLinks,
  onWindowOnLinksChange,
  busy,
  onPause,
  onResume,
}: {
  hasRoom: boolean;
  isPaused: boolean;
  canPause: boolean;
  canJudge: boolean;
  canExport: boolean;
  challengeId: number | null | undefined;
  /** The form of the room on screen, for practising with it in the demo. */
  judgingForm: JudgingDemoForm | null;
  focusMode: boolean;
  onFocusModeChange: (next: boolean) => void;
  windowOnLinks: boolean;
  onWindowOnLinksChange: (next: boolean) => void;
  busy: string | null;
  onPause: () => void;
  onResume: () => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const { demo } = useJudgingSource();
  const [confirmPause, setConfirmPause] = useState(false);
  const pauseDisabled = !hasRoom || busy === "pause" || !canPause;
  return (
    <>
      {hasRoom && isPaused && <StatusBadge tone="warning">{t("roomStatePaused")}</StatusBadge>}
      {!demo && (
        <Button asChild variant="outline">
          <Link
            href="/judging/demo"
            onNavigate={(event) => {
              const href = judgingForm && judgingDemoHref(judgingForm);
              if (!href) return;
              event.preventDefault();
              router.push(href);
            }}
          >
            {t("judgingDemoMode")}
          </Link>
        </Button>
      )}
      {!demo && hasRoom && !isPaused && (
        <Button
          {...judgingAnchor(JUDGING_ANCHORS.pauseRoom)}
          variant="outline"
          disabled={pauseDisabled}
          loading={busy === "pause"}
          onClick={() => setConfirmPause(true)}
        >
          {t("pause")}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            // The tour points View project here: it lives in this menu.
            {...judgingAnchor(JUDGING_ANCHORS.viewProject)}
            variant="outline"
            label={t("moreActions")}
          >
            <DotsThreeIcon aria-hidden="true" weight="bold" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          {canExport && challengeId && (
            <>
              <DropdownMenuLabel className="text-muted-foreground">
                {t("judgingMenuExport")}
              </DropdownMenuLabel>
              <DropdownMenuItem asChild>
                <a href={`${API_URL}${exportUrls(challengeId).queue}`}>{t("queueExportLabel")}</a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a href={`${API_URL}${exportUrls(challengeId).evaluations}`}>
                  {t("judgingExportEvaluations")}
                </a>
              </DropdownMenuItem>
            </>
          )}
          {canJudge && (
            <>
              {canExport && challengeId && <DropdownMenuSeparator />}
              <DropdownMenuLabel className="text-muted-foreground">
                {t("judgingMenuView")}
              </DropdownMenuLabel>
              <DropdownMenuCheckboxItem
                checked={focusMode}
                onCheckedChange={(checked) => onFocusModeChange(checked === true)}
              >
                {t("judgingExpanded")}
              </DropdownMenuCheckboxItem>
              {!demo && (
                <DropdownMenuCheckboxItem
                  className="max-lg:hidden"
                  checked={windowOnLinks}
                  onCheckedChange={(checked) => onWindowOnLinksChange(checked === true)}
                >
                  {t("judgingLinksInWindow")}
                </DropdownMenuCheckboxItem>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertModal
        open={confirmPause}
        onOpenChange={setConfirmPause}
        title={t("pauseRoomTitle")}
        description={t("pauseRoomDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("pause")}
        autoClose
        onConfirm={onPause}
      />
      {isPaused && hasRoom && canPause && (
        <Button
          {...judgingAnchor(JUDGING_ANCHORS.pauseRoom)}
          disabled={pauseDisabled}
          loading={busy === "pause"}
          onClick={onResume}
        >
          <PlayIcon aria-hidden="true" className="size-4" />
          {t("resume")}
        </Button>
      )}
    </>
  );
}

/**
 * H39/H40 live figures: only the ones with data, the pace as a quiet editable
 * value, one warning when the time per team does not fit, and the feed state.
 */
export function JudgingLiveBar({
  trailing,
  connected,
  hasConnected = true,
  progress,
  pace,
  challengeId,
  onTimingSaved,
}: {
  /** Replaces the feed state at the line's end, such as the demo's controls. */
  trailing?: React.ReactNode;
  connected: boolean;
  hasConnected?: boolean;
  progress: ChallengeProgress | null;
  pace: RoomPace | null;
  challengeId: number | null | undefined;
  onTimingSaved: () => void;
}) {
  const { t } = useLocale();
  const { api } = useJudgingSource();
  // H29: refresh only the legacy ETA fallback; authoritative projections come from pace.
  const now = useNow(30_000);
  const total = progress
    ? progress.waiting +
      progress.called +
      progress.inProgress +
      progress.evaluated +
      progress.disqualified +
      progress.other
    : 0;
  const remaining = progress ? progress.waiting + progress.called + progress.inProgress : null;
  const estimatedFinish = pace?.estimatedFinishAt
    ? formatEventClock(pace.estimatedFinishAt)
    : pace && pace.pendingCount > 0
      ? formatEventClock(
          now +
            (pace.pendingCount / pace.roomCount) *
              (pace.estimatedCycleMinutes ?? pace.desiredMinutesPerTeam) *
              60_000,
        )
      : null;
  const shortfall =
    pace?.insufficientTime && pace.remainingMinutes != null
      ? Math.max(0, Math.round(pace.requiredMinutes - pace.remainingMinutes))
      : 0;
  return (
    // The room's progress as one bar with its figures; no band of its own (T6).
    <LiveBar
      {...judgingAnchor(JUDGING_ANCHORS.stats)}
      className="static min-h-0 flex-col items-stretch gap-y-2 border-0 bg-transparent py-0"
    >
      <div className="flex min-h-7 min-w-0 flex-wrap items-baseline gap-x-(--page-section-gap) gap-y-1 text-sm">
        {progress && total > 0 && (
          <span className="font-semibold tabular-nums">
            {t("judgingEvaluatedOf", { done: progress.evaluated, total })}
          </span>
        )}
        {remaining !== null && total > 0 && (
          <Figure label={t("judgingRemaining")}>{remaining}</Figure>
        )}
        {estimatedFinish && (
          <Figure
            label={t("queueStatsEstFinish")}
            className={pace?.exceedsJudgingClose ? "text-destructive" : undefined}
            title={pace?.exceedsJudgingClose ? t("judgingEstimatedOverrun") : undefined}
          >
            {estimatedFinish}
          </Figure>
        )}
        {pace && (
          <span
            className={cn(
              "text-muted-foreground inline-flex items-center gap-1",
              pace.autoAdjusted && "text-warning",
            )}
            title={pace.autoAdjusted ? t("queueStatsAdjustedHint") : undefined}
          >
            {t("judgingPace")}{" "}
            <span className="text-foreground font-medium tabular-nums">
              {t("queueStatsMinutes", { count: Math.round(pace.effectiveMinutesPerTeam) })}
            </span>
            {challengeId && (
              <TrackTiming
                iconOnly
                challengeId={challengeId}
                onSaved={onTimingSaved}
                source={api.timing}
              />
            )}
          </span>
        )}
        {shortfall > 0 && (
          <span className="text-warning inline-flex items-center gap-(--space-related) font-medium">
            <WarningIcon aria-hidden="true" className="size-4" />
            {t("judgingTimeShortfall", { count: shortfall })}
          </span>
        )}
        <span className="ml-auto inline-flex flex-wrap items-center gap-x-4 gap-y-1">
          {trailing ?? <ConnectionIndicator connected={connected} hasConnected={hasConnected} />}
        </span>
      </div>
      {/* The track is always mounted so figures arriving later do not grow the bar (H72). */}
      <span aria-hidden="true" className="bg-border block h-1 w-full overflow-hidden rounded-full">
        {progress && total > 0 && (
          <span
            className="bg-primary block h-full rounded-full"
            style={{ width: `${Math.min(100, (progress.evaluated / total) * 100)}%` }}
          />
        )}
      </span>
    </LiveBar>
  );
}

function Figure({
  label,
  className,
  title,
  children,
}: {
  label: string;
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className="inline-flex items-baseline gap-(--space-related) whitespace-nowrap"
      title={title}
    >
      <span className="text-muted-foreground">{label}</span>
      <span className={cn("font-semibold tabular-nums", className)}>{children}</span>
    </span>
  );
}
