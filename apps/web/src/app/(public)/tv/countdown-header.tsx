"use client";

import type { PublicEvent } from "@/components/public/public-types";
import { EventPhaseDisplay, EventTimer, useEventPhase } from "@/components/public/timer";
import { useNow } from "@/hooks/use-now";
import { useLocale } from "@/lib/i18n";
import { type LiveScreenConfig, resolveTimer } from "@/lib/tv";
import { cn } from "@/lib/utils";
import { MarqueeText } from "./marquee-text";
import { TvHeaderCountdown, useStackedHeader } from "./tv-screen";

/** Null when there is no window to measure. */
function hackingProgress(event: PublicEvent | null, now: number): number | null {
  const start = event?.hackingStartsAt ? Date.parse(event.hackingStartsAt) : null;
  const end = event?.hackingEndsAt ? Date.parse(event.hackingEndsAt) : null;
  if (start === null || end === null || end <= start) return null;
  return Math.min(1, Math.max(0, (now - start) / (end - start)));
}

/** Twice as many on a row of their own, so the dots keep the same rhythm across the width. */
const SEGMENTS = 24;
const STACKED_SEGMENTS = SEGMENTS * 2;

const SEGMENT_SIZE = "0.8em";

/** The red marker keeps moving so the wall shows time passing between jumps. */
function SegmentBar({ progress, label }: { progress: number; label: string }) {
  const segments = useStackedHeader() ? STACKED_SEGMENTS : SEGMENTS;
  const current = Math.min(segments - 1, Math.floor(progress * segments));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(progress * 100)}
      className="relative flex shrink-0 justify-between px-[2em] pt-[0.35em] pb-[0.5em]"
    >
      {Array.from({ length: segments }, (_, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed positional segments.
          key={index}
          className={cn(
            "size-[0.8em] shrink-0 transition-colors duration-(--tv-motion-update) ease-(--tv-ease-in-out)",
            index < current && "bg-(--brand-ink)",
            index > current && "bg-(--brand-ink)/45",
          )}
        />
      ))}
      <span
        className="pointer-events-none absolute bottom-[0.5em] block size-[0.8em] transition-[left] duration-(--tv-motion-move) ease-(--tv-ease-in-out)"
        style={{
          left: `calc(2em + (100% - 4em - ${SEGMENT_SIZE}) * ${current / (segments - 1)})`,
        }}
      >
        <span
          key={current}
          className="block size-full bg-(--brand-red) motion-safe:animate-[tv-hop_var(--tv-motion-move)_var(--tv-ease-out)]"
        />
      </span>
    </div>
  );
}

export function CountdownHeader({
  config,
  event,
}: {
  config: LiveScreenConfig;
  event: PublicEvent | null;
}) {
  const { t } = useLocale();
  const stacked = useStackedHeader();
  const phase = useEventPhase(event);
  const resolved = resolveTimer(config, event);
  const now = useNow(30_000);
  const showProgress = config.timer.target === "auto" || config.timer.target === "hackingEndsAt";
  const progress =
    showProgress && phase.kind !== "hacking-starts-in" ? hackingProgress(event, now) : null;
  // Nothing left to count: a dead "--:--:--" would stay up for the rest of the event.
  if (resolved.kind === "phase" && phase.kind === "none") return null;
  const label =
    config.timer.label ??
    (resolved.kind === "fixed" || phase.kind === "none" || phase.kind === "hacking-remaining"
      ? t("timeRemaining")
      : phase.label);
  const digits = cn(
    "block shrink-0 font-display leading-none font-bold",
    stacked ? "text-[5.4em]" : "text-[4em] data-days:text-[2.8em]",
  );
  return (
    <TvHeaderCountdown>
      <div className="flex flex-1 items-center justify-between gap-[1.5em] px-[2em] pt-[0.25em]">
        <p className="font-display min-w-0 flex-1 text-[1.5em] font-bold">
          <MarqueeText text={label} />
        </p>
        {resolved.kind === "fixed" ? (
          <EventTimer endsAt={resolved.endsAt} className={digits} fixedCells />
        ) : (
          <EventPhaseDisplay phase={phase} className={digits} labelClassName="sr-only" fixedCells />
        )}
      </div>
      {progress !== null && <SegmentBar progress={progress} label={t("hackingWindow")} />}
    </TvHeaderCountdown>
  );
}
