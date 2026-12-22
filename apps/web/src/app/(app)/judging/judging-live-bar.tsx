"use client";

// H29, H35, H39, H40

import type { Language } from "@hackos/shared/locale";
import { resolveRoom } from "@hackos/shared/localized-text";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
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
import { IconButton } from "@/components/ui/icon-button";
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

const roomLabel = (room: Room, language: Language) =>
  [resolveRoom(room, language).name, room.queue_name].filter(Boolean).join(", ");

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
  const { t, language } = useLocale();
  const active = rooms.find((room) => room.id === activeRoomId);
  const activeLabel = active && roomLabel(active, language);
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
          className="text-muted-foreground hover:text-foreground max-w-[min(20rem,100%)] max-md:-ms-3 border-transparent bg-transparent shadow-none *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate"
        >
          <SelectValue placeholder={t("selectRoomPlaceholder")} />
        </SelectTrigger>
        <SelectContent>
          {rooms.map((room) => (
            <SelectItem key={room.id} value={String(room.id)}>
              {roomLabel(room, language)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** H35, H40 */
export function JudgingHeaderActions({
  only,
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
  /** A phone splits them: the menu beside the title, the room's state beside the room. */
  only?: "menu" | "room";
  hasRoom: boolean;
  isPaused: boolean;
  canPause: boolean;
  canJudge: boolean;
  canExport: boolean;
  challengeId: number | null | undefined;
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
  const demoLink = (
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
  );
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          // The tour points at View project in this menu.
          {...judgingAnchor(JUDGING_ANCHORS.viewProject)}
          variant="outline"
          label={t("moreActions")}
        >
          <DotsThreeIcon aria-hidden="true" weight="bold" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {!demo && (
          <DropdownMenuItem asChild className="md:hidden">
            {demoLink}
          </DropdownMenuItem>
        )}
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
  );
  if (only === "menu") return menu;
  return (
    <>
      {hasRoom && isPaused && (only !== "room" || !canPause) && (
        <StatusBadge tone="warning">{t("roomStatePaused")}</StatusBadge>
      )}
      {!demo && !only && (
        <Button asChild variant="outline">
          {demoLink}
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
      {!only && menu}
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

/** H39, H40 */
export function JudgingLiveBar({
  trailing,
  connected,
  hasConnected = true,
  progress,
  pace,
  challengeId,
  onTimingSaved,
}: {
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
  // H29: only the ETA fallback; authoritative projections come from pace.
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
      {/* Always mounted so late figures do not grow the bar (H72). */}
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
