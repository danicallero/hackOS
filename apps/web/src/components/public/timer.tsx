"use client";

import { FixedDigits } from "@/components/common/fixed-digits";
import { useNow } from "@/hooks/use-now";
import { type Translate, useLocale } from "@/lib/i18n";
import type { PublicEvent } from "./public-types";

function remaining(target: string | null, now: number) {
  if (!target) return null;
  return Math.max(0, new Date(target).getTime() - now);
}

const MAX_SECONDS_IN_HOURS = 48 * 3600;

function countdownParts(ms: number | null) {
  if (ms === null) return { days: 0, text: "--:--:--" };
  const seconds = Math.floor(ms / 1000);
  const totalHours = Math.floor(seconds / 3600);
  const days = seconds > MAX_SECONDS_IN_HOURS ? Math.floor(totalHours / 24) : 0;
  const minutes = Math.floor((seconds % 3600) / 60);
  const clock = [totalHours - days * 24, minutes, seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  return { days, text: days ? `${days}d ${clock}` : clock };
}

/** `data-days` lets a tight surface size the longer text down. */
function CountdownTime({
  ms,
  className,
  fixedCells,
}: {
  ms: number | null;
  className?: string;
  fixedCells: boolean;
}) {
  const { days, text } = countdownParts(ms);
  return (
    <time className={className} data-days={days || undefined}>
      {fixedCells ? <FixedDigits text={text} /> : text}
    </time>
  );
}

export function EventTimer({
  endsAt,
  className,
  fixedCells = false,
}: {
  endsAt: string | null;
  className?: string;
  /** Fixed-width digit cells keep venue screens from jittering. */
  fixedCells?: boolean;
}) {
  const now = useNow(1000);
  return (
    <CountdownTime ms={remaining(endsAt, now)} className={className} fixedCells={fixedCells} />
  );
}

type EventPhase =
  | { kind: "hacking-starts-in"; label: string; target: string }
  | { kind: "hacking-frozen"; label: string; ms: number }
  | { kind: "hacking-remaining"; label: string; target: string }
  | { kind: "judging-starts-in"; label: string; target: string }
  | { kind: "judging-remaining"; label: string; target: string }
  | { kind: "none" };

/**
 * Before hacking_starts_at the countdown must not tick: it holds the full span
 * unless the organizer opted to count down to the start. After hacking ends it
 * follows the judging window (queue_settings, H39).
 */
function computeEventPhase(event: PublicEvent | null, now: number, t: Translate): EventPhase {
  if (!event) return { kind: "none" };
  const start = event.hackingStartsAt ? new Date(event.hackingStartsAt).getTime() : null;
  const end = event.hackingEndsAt ? new Date(event.hackingEndsAt).getTime() : null;

  if (end === null) return { kind: "none" };

  if (start === null) {
    return {
      kind: "hacking-remaining",
      label: t("hackingEndsIn"),
      target: event.hackingEndsAt as string,
    };
  }

  if (now < start) {
    return event.showStartCountdown
      ? {
          kind: "hacking-starts-in",
          label: t("hackingStartsIn"),
          target: event.hackingStartsAt as string,
        }
      : { kind: "hacking-frozen", label: t("hackingWindow"), ms: end - start };
  }

  if (now < end) {
    return {
      kind: "hacking-remaining",
      label: t("hackingEndsIn"),
      target: event.hackingEndsAt as string,
    };
  }

  const judgingStart = event.judgingStartsAt ? new Date(event.judgingStartsAt).getTime() : null;
  const judgingEnd = event.judgingEndsAt ? new Date(event.judgingEndsAt).getTime() : null;

  if (judgingStart !== null && now < judgingStart) {
    return {
      kind: "judging-starts-in",
      label: t("judgingStartsIn"),
      target: event.judgingStartsAt as string,
    };
  }
  if (judgingEnd !== null && now < judgingEnd) {
    return {
      kind: "judging-remaining",
      label: t("judgingEndsIn"),
      target: event.judgingEndsAt as string,
    };
  }
  return { kind: "none" };
}

export function useEventPhase(event: PublicEvent | null): EventPhase {
  const { t } = useLocale();
  const now = useNow(1000);
  return computeEventPhase(event, now, t);
}

export function EventPhaseDisplay({
  phase,
  className,
  labelClassName = "text-muted-foreground text-sm",
  fixedCells = false,
}: {
  phase: EventPhase;
  className?: string;
  labelClassName?: string;
  fixedCells?: boolean;
}) {
  if (phase.kind === "none") return null;
  return (
    <>
      <p className={labelClassName}>{phase.label}</p>
      {phase.kind === "hacking-frozen" ? (
        <CountdownTime ms={phase.ms} className={className} fixedCells={fixedCells} />
      ) : (
        <EventTimer endsAt={phase.target} className={className} fixedCells={fixedCells} />
      )}
    </>
  );
}
