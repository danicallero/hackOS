"use client";

// H32, H36, H44

import { PlainButton } from "@/components/common/plain-button";
import { Progress } from "@/components/ui/progress";
import { surfaceVariants } from "@/components/ui/surface";
import { useNow } from "@/hooks/use-now";
import { useLocale } from "@/lib/i18n";
import type { QueueEntry } from "@/lib/queue";
import { cn } from "@/lib/utils";
import { entryLabel } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { type StageActionProps, StageActions, TimerButton } from "./stage-actions";
import { type TeamTimes, TONE_TEXT, useTeamClock } from "./team-clock";

/** On yellow the text is ink in both themes, buttons included. */
const NOT_STARTED =
  "border-transparent bg-(--button-warning) text-(--brand-ink) [--foreground:var(--brand-ink)] [--muted-foreground:var(--brand-ink)] [--primary:var(--brand-ink)] [--primary-foreground:var(--brand-cream)] [--button-primary-hover:color-mix(in_srgb,var(--brand-ink)_80%,var(--brand-cream))] [--button-primary-pressed:color-mix(in_srgb,var(--brand-ink)_90%,var(--brand-cream))]";

/** The same room for every judge in it, whatever page each one has open. */
export function StageBar({
  preparationSeconds,
  presentationMinutes,
  shownId,
  ended,
  bigClock = false,
  onOpenTeam,
  ...actions
}: StageActionProps &
  TeamTimes & {
    /** The team whose page is in sight, which already has its name on top. */
    shownId: number | null;
    /** Who has just presented, until the next one comes in. */
    ended: QueueEntry | null;
    /** The desk already shows the clock across half the page. */
    bigClock?: boolean;
    onOpenTeam: (entry: QueueEntry) => void;
  }) {
  const { t } = useLocale();
  const { active, next, waiting } = actions;
  const clock = useTeamClock(active, { preparationSeconds, presentationMinutes });
  const door = useDoorText(next, shownId);
  if (!active && !next && !waiting && !ended) return null;
  const setup = active !== null && !clock.presenting;
  const state = active
    ? clock.state.text
    : ended
      ? ended.id === shownId
        ? t("judgingPresentationOver")
        : t("judgingTeamFinished", { team: entryLabel(ended, t) })
      : t("judgingNobodyInRoom");
  return (
    <section
      aria-label={t("judgingInRoom")}
      data-stage={setup ? "setup" : active ? "presenting" : "empty"}
      className="bg-background sticky bottom-0 z-sticky shrink-0 pb-2"
    >
      <div
        className={cn(
          surfaceVariants({ padding: "none" }),
          "relative flex min-h-20 flex-wrap items-center gap-x-(--space-within-section) gap-y-2 overflow-hidden px-(--inset-surface) py-(--inset-compact) transition-colors",
          setup && NOT_STARTED,
        )}
      >
        {active && (
          <div className="flex items-center gap-1">
            {!bigClock && (
              <span
                {...judgingAnchor(JUDGING_ANCHORS.timers, active.id)}
                className={cn(
                  "type-figure text-4xl whitespace-nowrap tabular-nums transition-colors",
                  clock.presenting && TONE_TEXT[clock.tone],
                )}
              >
                {clock.figure}
              </span>
            )}
            <TimerButton {...actions} />
          </div>
        )}
        <div className="min-w-0 flex-1 basis-40">
          <p aria-live="polite" className="type-subheading line-clamp-2 wrap-anywhere">
            {active && active.id !== shownId ? (
              <PlainButton
                className="text-left hover:underline"
                onClick={() => onOpenTeam(active)}
              >{`${entryLabel(active, t)}, ${state.toLocaleLowerCase()}`}</PlainButton>
            ) : (
              state
            )}
          </p>
          <p
            className={cn(
              "text-muted-foreground text-sm tabular-nums",
              clock.late && "font-medium",
            )}
          >
            {setup && <span className="block">{clock.preparation}</span>}
            <span className="line-clamp-2 wrap-anywhere">{door}</span>
          </p>
        </div>
        <StageActions {...actions} />
        {clock.presenting && !bigClock && (
          <Progress
            size="thin"
            className="absolute inset-x-0 top-0 rounded-none"
            aria-label={t("presentationTimerProgress")}
            value={clock.progress}
            tone={clock.tone}
          />
        )}
      </div>
    </section>
  );
}

/** Whether somebody is already outside is what tells a judge if they can let a team go. */
function useDoorText(next: QueueEntry | null, shownId: number | null): string {
  const { t } = useLocale();
  const now = useNow(30_000);
  if (!next) return t("judgingNobodyAtDoor");
  const minutes = next.called_at
    ? Math.max(0, Math.floor((now - Date.parse(next.called_at)) / 60_000))
    : 0;
  const team = entryLabel(next, t);
  // Its name is already the title of the page and on the button.
  if (next.id === shownId)
    return minutes === 0 ? t("judgingAtDoor") : t("judgingAtDoorFor", { count: minutes });
  return minutes === 0
    ? t("judgingNextAtDoor", { team })
    : t("judgingNextAtDoorFor", { team, count: minutes });
}
