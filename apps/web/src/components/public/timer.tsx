"use client";

import { FixedDigits } from "@/components/common/fixed-digits";
import { useNow } from "@/hooks/use-now";
import { type Translate, useLocale } from "@/lib/i18n";
import type { PublicEvent } from "./public-types";

function remaining(target: string | null, now: number) {
  if (!target) return null;
  return Math.max(0, new Date(target).getTime() - now);
}

/** `withDays` keeps a countdown of weeks readable; venue screens stay in hours. */
function clockParts(ms: number, withDays: boolean) {
  const seconds = Math.floor(ms / 1000);
  const totalHours = Math.floor(seconds / 3600);
  const days = withDays && totalHours >= 100 ? Math.floor(totalHours / 24) : 0;
  return {
    days,
    hours: totalHours - days * 24,
    minutes: Math.floor((seconds % 3600) / 60),
    seconds: seconds % 60,
  };
}

const padded = (value: number) => String(value).padStart(2, "0");

function formatted(ms: number | null, withDays = false) {
  if (ms === null) return "--:--:--";
  const { days, hours, minutes, seconds } = clockParts(ms, withDays);
  const clock = [hours, minutes, seconds].map(padded).join(":");
  return days ? `${days} d ${clock}` : clock;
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
  const text = formatted(remaining(endsAt, now), !fixedCells);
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
        <time className={className}>
          {fixedCells ? <FixedDigits text={formatted(phase.ms)} /> : formatted(phase.ms)}
        </time>
      ) : (
        <EventTimer endsAt={phase.target} className={className} fixedCells={fixedCells} />
      )}
    </>
  );
}

export function EventCountdown({ phase }: { phase: Exclude<EventPhase, { kind: "none" }> }) {
  const { t } = useLocale();
  const now = useNow(1000);
  const ms = phase.kind === "hacking-frozen" ? phase.ms : (remaining(phase.target, now) ?? 0);
  const { days, hours, minutes, seconds } = clockParts(ms, true);
  const units = [
    { label: t("countdownDays"), value: days },
    { label: t("countdownHours"), value: hours },
    { label: t("countdownMinutes"), value: minutes },
    { label: t("countdownSeconds"), value: seconds },
  ].slice(days ? 0 : 1);
  return (
    <time className="flex divide-x py-4">
      {units.map(({ label, value }) => (
        <span
          key={label}
          className="flex min-w-0 flex-1 flex-col gap-2 pl-3 first:pl-0 sm:gap-4 sm:pl-8"
        >
          <FixedDigits
            text={padded(value)}
            className="font-display text-5xl leading-none sm:text-7xl xl:text-8xl"
          />{" "}
          <span className="text-muted-foreground text-sm sm:text-base">{label}</span>
        </span>
      ))}
    </time>
  );
}
