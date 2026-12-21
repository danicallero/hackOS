"use client";

import { FixedDigits } from "@/components/common/fixed-digits";
import { useNow } from "@/hooks/use-now";
import { type Translate, useLocale } from "@/lib/i18n";
import type { PublicEvent } from "./public-types";

function remaining(target: string | null, now: number) {
  if (!target) return null;
  return Math.max(0, new Date(target).getTime() - now);
}

function formatted(ms: number | null) {
  if (ms === null) return "--:--:--";
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [hours, minutes, seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");
}

export function EventTimer({
  endsAt,
  className,
  fixedCells = false,
}: {
  endsAt: string | null;
  className?: string;
  /** Venue screens: each digit in its own fixed-width cell so the display never jitters. */
  fixedCells?: boolean;
}) {
  const now = useNow(1000);
  const text = formatted(remaining(endsAt, now));
  return <time className={className}>{fixedCells ? <FixedDigits text={text} /> : text}</time>;
}

type EventPhase =
  | { kind: "hacking-starts-in"; label: string; target: string }
  | { kind: "hacking-frozen"; label: string; ms: number }
  | { kind: "hacking-remaining"; label: string; target: string }
  | { kind: "judging-starts-in"; label: string; target: string }
  | { kind: "judging-remaining"; label: string; target: string }
  | { kind: "none" };

/**
 * Before hacking_starts_at the countdown must not tick: it either sits frozen
 * on the full hacking_ends_at - hacking_starts_at span, or (if the organizer
 * opted in) counts down toward the start instead. Once hacking ends, the same
 * widget hands off to the judging window (queue_settings, H39) if one is set.
 */
function computeEventPhase(event: PublicEvent | null, now: number, t: Translate): EventPhase {
  if (!event) return { kind: "none" };
  const start = event.hackingStartsAt ? new Date(event.hackingStartsAt).getTime() : null;
  const end = event.hackingEndsAt ? new Date(event.hackingEndsAt).getTime() : null;

  if (end === null) return { kind: "none" };

  if (start === null) {
    // No start configured: keep the legacy plain countdown-to-end behavior.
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

/** Ticks every second so callers can decide whether/how to render the current phase. */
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
        <time className={className}>
          {fixedCells ? <FixedDigits text={formatted(phase.ms)} /> : formatted(phase.ms)}
        </time>
      ) : (
        <EventTimer endsAt={phase.target} className={className} fixedCells={fixedCells} />
      )}
    </>
  );
}
