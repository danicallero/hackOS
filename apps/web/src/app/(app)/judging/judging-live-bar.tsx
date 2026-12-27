"use client";

// H29, H35, H39, H40

import type { Language } from "@hackos/shared/locale";
import { resolveRoom } from "@hackos/shared/localized-text";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConnectionIndicator, LiveBar } from "@/components/common/live-bar";
import { MoreMenu } from "@/components/common/more-menu";
import { QueueSettingsLink } from "@/components/queue/queue-settings-link";
import { useMinutes } from "@/components/queue/queue-times";
import { RoomStatus } from "@/components/queue/room-status";
import { PauseRoomModal } from "@/components/queue/room-switch";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HoverHint } from "@/components/ui/tooltip";
import { formatEventClock } from "@/lib/datetime";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { type JudgingDemoForm, judgingDemoHref } from "@/lib/judging-demo-form";
import {
  type ChallengeProgress,
  exportUrls,
  type QueueEntry,
  type Room,
  type RoomPace,
} from "@/lib/queue";
import { cn } from "@/lib/utils";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { useJudgingSource } from "./judging-source";
import { SendBackModal, type StageActionProps } from "./stage-actions";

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
    <HoverHint text={activeLabel} whenCut>
      <div {...judgingAnchor(JUDGING_ANCHORS.room)} className="min-w-0 max-w-full">
        <Select
          value={activeRoomId ? String(activeRoomId) : ""}
          onValueChange={(value) => onSelectRoom(Number(value))}
          disabled={roomsLoading || rooms.length === 0}
        >
          <SelectTrigger
            id="queue-room"
            aria-label={t("roomLabel")}
            className="max-w-full md:max-w-96 font-medium md:-ms-3 border-transparent bg-transparent shadow-none *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate"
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
    </HoverHint>
  );
}

/** H35, H40 */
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
  sendBack,
}: {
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
  /** Absent with nobody in the room. */
  sendBack?: { active: QueueEntry } & Pick<StageActionProps, "canJudge" | "onStageAction">;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const { demo } = useJudgingSource();
  const [confirming, setConfirming] = useState<"pause" | "send-back" | null>(null);
  const close = (open: boolean) => !open && setConfirming(null);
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
  const menu = (
    <>
      <MoreMenu
        {...judgingAnchor(JUDGING_ANCHORS.stageMenu, sendBack?.active.id)}
        menuClassName="w-60"
      >
        {hasRoom && !isPaused && (
          <DropdownMenuItem disabled={pauseDisabled} onSelect={() => setConfirming("pause")}>
            {t("pauseRoom")}
          </DropdownMenuItem>
        )}
        {sendBack && (
          <DropdownMenuItem
            disabled={!sendBack.canJudge || busy != null}
            onSelect={() => setConfirming("send-back")}
          >
            {t("judgingSendTeamBack")}
          </DropdownMenuItem>
        )}
        {!demo && (
          <DropdownMenuItem asChild>
            <Link {...demoLink} />
          </DropdownMenuItem>
        )}
        {canExport && challengeId && (
          <>
            <DropdownMenuSeparator />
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
            <DropdownMenuSeparator />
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
      <PauseRoomModal open={confirming === "pause"} onOpenChange={close} onConfirm={onPause} />
      {sendBack && (
        <SendBackModal
          active={sendBack.active}
          onStageAction={sendBack.onStageAction}
          open={confirming === "send-back"}
          onOpenChange={close}
        />
      )}
    </>
  );
  return (
    <>
      {hasRoom && isPaused && !canPause && <RoomStatus status="paused" />}
      {menu}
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
  connected,
  hasConnected = true,
  progress,
  pace,
  queueHref,
}: {
  connected: boolean;
  hasConnected?: boolean;
  progress: ChallengeProgress | null;
  pace: RoomPace | null;
  /** Absent for those who may not open the queue. */
  queueHref?: string;
}) {
  const { t } = useLocale();
  const minutes = useMinutes();
  const configured = minutes((pace?.configuredPresentationSeconds ?? 0) / 60);
  const advised = minutes(pace?.effectiveMinutesPerTeam ?? 0);
  // Teams that overrun can leave too little time while the configured one still fits.
  const shortened = pace?.autoAdjusted && advised !== configured;
  const total = progress
    ? progress.waiting +
      progress.called +
      progress.inProgress +
      progress.evaluated +
      progress.disqualified +
      progress.other
    : 0;
  const estimatedFinish = pace?.estimatedFinishAt ? formatEventClock(pace.estimatedFinishAt) : null;
  const shortfall =
    pace?.insufficientTime && pace.remainingMinutes != null
      ? Math.max(0, Math.round(pace.requiredMinutes - pace.remainingMinutes))
      : 0;
  return (
    <LiveBar
      {...judgingAnchor(JUDGING_ANCHORS.stats)}
      className="static min-h-0 flex-col items-stretch gap-y-2 border-0 bg-transparent py-0"
    >
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-(--space-within-section) gap-y-1 text-sm">
        {progress && total > 0 && (
          <span className="font-semibold tabular-nums">
            {t("judgingEvaluatedOf", { done: progress.evaluated, total })}
          </span>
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
        {shortened && (
          <Figure
            label={t("presentationTime")}
            className="text-warning"
            title={t("queueStatsAdjustedHint")}
          >
            {t("presentationTimeShortened", { time: advised, configured })}
          </Figure>
        )}
        {queueHref && <QueueSettingsLink href={queueHref} />}
        {shortfall > 0 && (
          <span className="text-warning inline-flex items-center gap-(--space-related) font-medium">
            <WarningIcon aria-hidden="true" className="size-4" />
            {t("judgingTimeShortfall", { count: shortfall })}
          </span>
        )}
        {!connected && (
          <span className="ml-auto">
            <ConnectionIndicator connected={false} hasConnected={hasConnected} />
          </span>
        )}
      </div>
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
    <HoverHint text={title}>
      <span className="inline-flex items-baseline gap-(--space-related) whitespace-nowrap">
        <span className="text-muted-foreground">{label}</span>
        <span className={cn("font-semibold tabular-nums", className)}>{children}</span>
      </span>
    </HoverHint>
  );
}
