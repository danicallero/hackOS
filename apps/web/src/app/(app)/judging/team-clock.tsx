"use client";

// H32, H39, #926

import { Progress } from "@/components/ui/progress";
import { useNow } from "@/hooks/use-now";
import { useLocale } from "@/lib/i18n";
import { preparationElapsedSeconds, presentationTimerState } from "@/lib/judging-workspace";
import type { QueueEntry } from "@/lib/queue";
import type { Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { secondsLabel } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";

export interface TeamTimes {
  preparationSeconds: number | null;
  /** H39: the time a presentation started now would get. */
  presentationMinutes: number | null;
}

/** Before Start the whole time is still ahead, so preparing never looks like presenting. */
export function useTeamClock(
  entry: QueueEntry | null,
  { preparationSeconds, presentationMinutes }: TeamTimes,
) {
  const { t } = useLocale();
  const now = useNow(1000);
  const presenting = entry?.status === "presenting";
  const paused = Boolean(entry?.presentation_paused_at);
  const timer = presentationTimerState(
    presenting ? entry.presentation_started_at : null,
    presenting && entry.presentation_total_seconds != null
      ? entry.presentation_total_seconds / 60
      : presentationMinutes,
    now,
    entry?.presentation_paused_at ?? null,
    entry?.presentation_paused_seconds ?? 0,
  );
  const left = timer.totalSeconds === null ? null : timer.totalSeconds - timer.elapsedSeconds;
  const figure =
    left === null
      ? secondsLabel(timer.elapsedSeconds)
      : left < 0
        ? `+${secondsLabel(-left)}`
        : secondsLabel(left);
  const prepared =
    !entry || presenting
      ? null
      : preparationElapsedSeconds(entry.room_entered_at ?? null, null, now);
  const late = prepared !== null && preparationSeconds !== null && prepared > preparationSeconds;
  const state: { tone: Tone; text: string } = !presenting
    ? { tone: "warning", text: t("presentationNotStarted") }
    : paused
      ? { tone: "warning", text: t("presentationTimerPaused") }
      : timer.tone === "danger"
        ? { tone: "danger", text: t("timeLimitExceeded") }
        : timer.tone === "warning"
          ? { tone: "warning", text: t("wrapUp") }
          : { tone: "brand", text: t("presenting") };
  return {
    presenting,
    figure,
    state,
    tone: timer.tone,
    progress: timer.progressValue,
    late,
    preparation:
      prepared === null
        ? null
        : `${t("preparationTime")} ${secondsLabel(prepared)}${
            preparationSeconds === null ? "" : ` / ${secondsLabel(preparationSeconds)}`
          }`,
  };
}

export const TONE_TEXT = {
  default: "",
  warning: "text-warning",
  danger: "text-destructive",
} as const;

/** Read from across the room. */
export function BigTeamClock({ entry, ...times }: { entry: QueueEntry } & TeamTimes) {
  const { t } = useLocale();
  const clock = useTeamClock(entry, times);
  return (
    <div
      {...judgingAnchor(JUDGING_ANCHORS.timers, entry.id)}
      className="flex w-full min-w-0 flex-col items-center gap-4"
    >
      <span
        className={cn(
          "type-figure text-[clamp(5rem,26cqw,15rem)] leading-none whitespace-nowrap",
          clock.presenting ? TONE_TEXT[clock.tone] : "text-muted-foreground",
        )}
      >
        {clock.figure}
      </span>
      <span className="type-section-title">{clock.state.text}</span>
      {clock.preparation && (
        <p className={cn("text-sm tabular-nums", clock.late ? "text-warning" : "type-meta")}>
          {clock.preparation}
        </p>
      )}
      {clock.presenting && (
        <Progress
          aria-label={t("presentationTimerProgress")}
          value={clock.progress}
          tone={clock.tone}
        />
      )}
    </div>
  );
}
