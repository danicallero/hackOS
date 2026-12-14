"use client";

// The judging top bar (H29): room, live numbers and the room actions. It stays visible in
// View project, so the numbers never leave the screen.

import { AppWindowIcon } from "@phosphor-icons/react/dist/csr/AppWindow";
import { ArrowsInSimpleIcon } from "@phosphor-icons/react/dist/csr/ArrowsInSimple";
import { ArrowsOutSimpleIcon } from "@phosphor-icons/react/dist/csr/ArrowsOutSimple";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { GraduationCapIcon } from "@phosphor-icons/react/dist/csr/GraduationCap";
import { PauseIcon } from "@phosphor-icons/react/dist/csr/Pause";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertModal } from "@/components/common/alert-modal";
import { IconButton } from "@/components/common/icon-button";
import { TrackTiming } from "@/components/projects/track-timing";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Surface } from "@/components/ui/surface";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { type JudgingDemoForm, judgingDemoHref } from "@/lib/judging-demo-form";
import { type ChallengeProgress, exportUrls, type Room, type RoomPace } from "@/lib/queue";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { useJudgingSource } from "./judging-source";
import { JudgingStats } from "./queue-panel";

export function JudgingTopBar({
  rooms,
  activeRoomId,
  roomsLoading,
  onSelectRoom,
  progress,
  pace,
  challengeId,
  judgingForm,
  onTimingSaved,
  canJudge,
  canOperate,
  canExport,
  focusMode,
  onFocusModeChange,
  windowOnLinks,
  onWindowOnLinksChange,
  isPaused,
  busy,
  onPause,
  onResume,
}: {
  rooms: Room[];
  activeRoomId: number | null;
  roomsLoading: boolean;
  onSelectRoom: (roomId: number) => void;
  progress: ChallengeProgress | null;
  pace: RoomPace | null;
  challengeId: number | null | undefined;
  /** The form of the room on screen, for practising with it in the demo. */
  judgingForm: JudgingDemoForm | null;
  onTimingSaved: () => void;
  canJudge: boolean;
  canOperate: boolean;
  canExport: boolean;
  focusMode: boolean;
  onFocusModeChange: (next: boolean) => void;
  windowOnLinks: boolean;
  onWindowOnLinksChange: (next: boolean) => void;
  isPaused: boolean;
  busy: string | null;
  onPause: () => void;
  onResume: () => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const { api, demo } = useJudgingSource();
  const pauseToggleDisabled = !activeRoomId || busy === "pause" || (!canOperate && !canJudge);
  return (
    <Surface padding="none" className="px-5 py-3">
      {/* Fluid header (H29, issue #61): room, live numbers and actions share one row and
          wrap under tight widths (tiling WMs, tablet/mobile) instead of overflowing the card.
          The numbers live here so they stay visible in View project. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 xl:grid-cols-[12rem_minmax(0,1fr)_auto] 2xl:grid-cols-[14rem_minmax(0,1fr)_auto] 2xl:gap-x-8">
        <div {...judgingAnchor(JUDGING_ANCHORS.room)} className="min-w-0 sm:max-w-64 xl:max-w-none">
          <Select
            value={activeRoomId ? String(activeRoomId) : ""}
            onValueChange={(value) => onSelectRoom(Number(value))}
            disabled={roomsLoading || rooms.length === 0}
          >
            <SelectTrigger
              id="queue-room"
              aria-label={t("roomLabel")}
              className="w-full *:data-[slot=select-value]:block *:data-[slot=select-value]:text-left"
            >
              <SelectValue placeholder={t("selectRoomPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {rooms.map((room) => (
                <SelectItem key={room.id} value={String(room.id)}>
                  {room.queue_name ? `${room.name} - ${room.queue_name}` : room.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <JudgingStats
          progress={progress}
          pace={pace}
          timingAction={
            challengeId && (
              <TrackTiming
                iconOnly
                challengeId={challengeId}
                onSaved={onTimingSaved}
                source={api.timing}
              />
            )
          }
        />

        <div className="flex shrink-0 items-center gap-1.5">
          {!demo && (
            <IconButton
              asChild
              label={t("judgingDemoOpen")}
              title={t("judgingDemoOpen")}
              variant="outline"
            >
              <Link
                href="/judging/demo"
                onNavigate={(event) => {
                  const href = judgingForm && judgingDemoHref(judgingForm);
                  if (!href) return;
                  event.preventDefault();
                  router.push(href);
                }}
              >
                <GraduationCapIcon aria-hidden="true" className="size-4" />
              </Link>
            </IconButton>
          )}
          {canJudge && (
            <>
              {!demo && (
                <IconButton
                  className="hidden lg:inline-flex"
                  label={t("reviewWindowOnLinks")}
                  title={t("reviewWindowOnLinks")}
                  variant={windowOnLinks ? "default" : "outline"}
                  aria-pressed={windowOnLinks}
                  onClick={() => onWindowOnLinksChange(!windowOnLinks)}
                >
                  <AppWindowIcon aria-hidden="true" className="size-4" />
                </IconButton>
              )}
              {/* The label shows whenever there is room for it; the icon alone below sm. */}
              <Button
                {...judgingAnchor(JUDGING_ANCHORS.viewProject)}
                className="hidden sm:inline-flex"
                variant={focusMode ? "default" : "outline"}
                aria-pressed={focusMode}
                onClick={() => onFocusModeChange(!focusMode)}
              >
                {focusMode ? (
                  <ArrowsInSimpleIcon aria-hidden="true" className="size-4" />
                ) : (
                  <ArrowsOutSimpleIcon aria-hidden="true" className="size-4" />
                )}
                {t("judgingExpanded")}
              </Button>
              <IconButton
                {...judgingAnchor(JUDGING_ANCHORS.viewProject)}
                className="sm:hidden"
                label={t("judgingExpanded")}
                title={t("judgingExpanded")}
                variant={focusMode ? "default" : "outline"}
                aria-pressed={focusMode}
                onClick={() => onFocusModeChange(!focusMode)}
              >
                {focusMode ? (
                  <ArrowsInSimpleIcon aria-hidden="true" className="size-4" />
                ) : (
                  <ArrowsOutSimpleIcon aria-hidden="true" className="size-4" />
                )}
              </IconButton>
            </>
          )}
          {isPaused ? (
            <>
              <Button
                {...judgingAnchor(JUDGING_ANCHORS.pauseRoom)}
                className="hidden sm:inline-flex"
                disabled={pauseToggleDisabled}
                onClick={onResume}
                loading={busy === "pause"}
              >
                <PlayIcon aria-hidden="true" className="size-4" />
                {t("resume")}
              </Button>
              <IconButton
                {...judgingAnchor(JUDGING_ANCHORS.pauseRoom)}
                className="sm:hidden"
                label={t("resume")}
                title={t("resume")}
                disabled={pauseToggleDisabled}
                onClick={onResume}
                loading={busy === "pause"}
              >
                <PlayIcon aria-hidden="true" className="size-4" />
              </IconButton>
            </>
          ) : (
            <AlertModal
              title={t("pauseRoomTitle")}
              description={t("pauseRoomDescription")}
              cancelLabel={t("cancel")}
              confirmLabel={t("pause")}
              autoClose
              onConfirm={onPause}
              trigger={
                <IconButton
                  {...judgingAnchor(JUDGING_ANCHORS.pauseRoom)}
                  label={t("pause")}
                  title={t("pause")}
                  variant="outline"
                  disabled={pauseToggleDisabled}
                >
                  <PauseIcon aria-hidden="true" className="size-4" />
                </IconButton>
              }
            />
          )}

          {canExport && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton
                  label={t("exportData")}
                  title={t("exportData")}
                  variant="outline"
                  disabled={!challengeId}
                >
                  <DownloadSimpleIcon aria-hidden="true" className="size-4" />
                </IconButton>
              </DropdownMenuTrigger>
              {challengeId && (
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem asChild>
                    <a href={`${API_URL}${exportUrls(challengeId).queue}`}>
                      <DownloadSimpleIcon aria-hidden="true" className="size-4" />
                      {t("queueExportLabel")}
                    </a>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <a href={`${API_URL}${exportUrls(challengeId).evaluations}`}>
                      <DownloadSimpleIcon aria-hidden="true" className="size-4" />
                      {t("evaluationsExport")}
                    </a>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              )}
            </DropdownMenu>
          )}
        </div>
      </div>
    </Surface>
  );
}
