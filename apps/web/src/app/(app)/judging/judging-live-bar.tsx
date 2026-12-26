"use client";

// H29, H35, H39, H40

import type { Language } from "@hackos/shared/locale";
import { resolveRoom } from "@hackos/shared/localized-text";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ConnectionIndicator, LiveBar } from "@/components/common/live-bar";
import { Meter } from "@/components/common/meter";
import { MoreMenu } from "@/components/common/more-menu";
import { TrackTiming } from "@/components/projects/track-timing";
import { useMinutes } from "@/components/queue/queue-times";
import { RoomStatus } from "@/components/queue/room-status";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { LinkButton } from "@/components/ui/link-button";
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
import { titleWhenCut } from "@/lib/title-when-cut";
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
          {...titleWhenCut(activeLabel)}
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
  const demoLink = {
    href: "/judging/demo",
    onNavigate: (event: { preventDefault: () => void }) => {
      const href = judgingForm && judgingDemoHref(judgingForm);
      if (!href) return;
      event.preventDefault();
      router.push(href);
    },
    children: t("judgingDemoMode"),
  };
  // The tour points at View project in this menu.
  const menu = (
    <MoreMenu {...judgingAnchor(JUDGING_ANCHORS.viewProject)} menuClassName="w-60">
      {!demo && (
        <DropdownMenuItem asChild className="md:hidden">
          <Link {...demoLink} />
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
    </MoreMenu>
  );
  if (only === "menu") return menu;
  return (
    <>
      {hasRoom && isPaused && (only !== "room" || !canPause) && <RoomStatus status="paused" />}
      {!demo && !only && <LinkButton variant="outline" {...demoLink} />}
      {!demo && hasRoom && !isPaused && (
        <Button
          {...judgingAnchor(JUDGING_ANCHORS.pauseRoom)}
          variant="outline"
          disabled={pauseDisabled}
          loading={busy === "pause"}
          onClick={() => setConfirmPause(true)}
        >
          {t("pauseRoom")}
        </Button>
      )}
      {!only && menu}
      <AlertModal
        open={confirmPause}
        onOpenChange={setConfirmPause}
        title={t("pauseRoomTitle")}
        description={t("pauseRoomDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("pauseRoom")}
        warning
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
          {t("resumeRoom")}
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
  const minutes = useMinutes();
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
      <div className="flex min-h-7 min-w-0 flex-wrap items-baseline gap-x-(--space-within-section) gap-y-1 text-sm">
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
          <>
            <Figure
              label={t("presentationTime")}
              className={pace.autoAdjusted ? "text-warning" : undefined}
              title={pace.autoAdjusted ? t("queueStatsAdjustedHint") : undefined}
            >
              {pace.autoAdjusted
                ? t("presentationTimeShortened", {
                    time: minutes(pace.effectiveMinutesPerTeam),
                    configured: minutes(pace.configuredPresentationSeconds / 60),
                  })
                : minutes(pace.configuredPresentationSeconds / 60)}
            </Figure>
            <span className="inline-flex items-center gap-1">
              <Figure label={t("preparationTime")}>
                {minutes(pace.configuredPreparationSeconds / 60)}
              </Figure>
              {challengeId && (
                <TrackTiming
                  challengeId={challengeId}
                  onSaved={onTimingSaved}
                  source={api.timing}
                />
              )}
            </span>
          </>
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
      <Meter share={progress && total > 0 ? progress.evaluated / total : 0} />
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
