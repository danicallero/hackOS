"use client";

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { EventLockup } from "@/components/common/brand";
import { useNow } from "@/hooks/use-now";
import { useTvScale } from "@/hooks/use-tv-scale";
import { cn } from "@/lib/utils";
import { TV_OUTLINE, TV_TONE } from "./tv-blocks";

/**
 * The frame every TV view renders inside (H41: adapt to whatever screen is on
 * the wall). It owns three things no individual view should re-decide:
 *
 *  - the surface is exactly one screen — `h-dvh`, never scrolls, because
 *    nobody can scroll a TV;
 *  - the root font size, from `useTvScale`, so views authored in `em` fill a
 *    1080p panel, a 4K wall and a portrait totem alike;
 *  - whether the layout is portrait, handed to views that stack differently.
 *
 * Views therefore size themselves in `em` (`text-[2em]`, `p-[1.5em]`), not in
 * Tailwind's rem-based steps, which would stay pinned to the browser root and
 * ignore the screen entirely.
 */
import { TvMark } from "./tv-mark";

export function TvScreen({
  children,
  className,
  fill = false,
}: {
  children: React.ReactNode | ((layout: { portrait: boolean }) => React.ReactNode);
  className?: string;
  /** Renders into its parent's box instead of the viewport — the TV control
   * page's draft preview embeds the real kiosk view at preview size rather
   * than reimplementing its layout. */
  fill?: boolean;
}) {
  const { ref, scale, portrait } = useTvScale();
  return (
    <div
      ref={ref}
      className={cn(
        "bg-background text-foreground overflow-hidden",
        fill ? "h-full w-full" : "h-dvh w-dvw",
      )}
    >
      {/* `leading-*` is not cosmetic here: globals.css sets a fixed
          `line-height: 1.25rem` on body, which every `em`-sized TV text would
          otherwise inherit — a 30px paragraph inside a 20px line box, i.e.
          lines printed on top of each other. A unitless leading scales with
          whatever font size each block picks. */}
      <div
        style={{ fontSize: `${scale * 16}px` }}
        className={cn("flex h-full w-full flex-col overflow-hidden leading-[1.35]", className)}
      >
        {typeof children === "function" ? children({ portrait }) : children}
      </div>
    </div>
  );
}

// Intentionally the display device's own clock, always 24 h, not the event zone: a TV
// header tells the room what time its screen thinks it is.
const clockFormatter = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Wall clock, shared by every TV header. Ticks on the minute, not the second. */
function TvClock({ className }: { className?: string }) {
  const now = new Date(useNow(30_000));
  return (
    <time className={cn("font-mono tabular-nums", className)} dateTime={now.toISOString()}>
      {clockFormatter.formatToParts(now).map((part, index) =>
        part.type === "literal" ? (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed positions of one formatted time.
            key={index}
            className="motion-safe:animate-[tv-blink_1s_steps(1,end)_infinite]"
          >
            {part.value}
          </span>
        ) : (
          part.value
        ),
      )}
    </time>
  );
}

/**
 * Standard header: the event on an ink band with a live marker, then what this
 * screen is and the time on a yellow block. `eventName` replaces the product
 * wordmark when the organizer has named the event — on a venue wall the
 * hackathon's name is the useful one.
 */
export function TvHeader({
  title,
  icon: Icon,
  eventName,
  children,
}: {
  title?: string;
  icon?: PhosphorIcon;
  eventName?: string | null;
  /** Extra blocks between the title and the clock, e.g. the hacking countdown. */
  children?: React.ReactNode;
}) {
  return (
    <header
      className={cn(
        // One fixed height so the bar never jumps when the mode changes.
        "flex h-[6em] shrink-0 items-stretch border-b-[0.14em] border-(--brand-ink) bg-(--brand-ink)",
      )}
    >
      <div className={cn(TV_TONE.ink, "flex min-w-0 flex-1 items-center gap-[1em]", "px-[1.5em]")}>
        <EventLockup className="h-[3.4em] shrink-0" />
        <TvMark />
        <span className="sr-only">{eventName}</span>
      </div>
      {title && (
        <div
          className={cn(
            TV_TONE.cream,
            "flex shrink-0 items-center gap-[0.5em] border-l-[0.14em] border-(--brand-ink)",
            "px-[2em]",
          )}
        >
          {Icon && <Icon className="size-[1.6em] shrink-0" aria-hidden="true" />}
          <h1 className="font-display text-[1.6em] font-bold text-balance">{title}</h1>
        </div>
      )}
      {children && (
        <div
          className={cn(
            TV_TONE.yellow,
            "flex shrink-0 items-stretch border-l-[0.14em] border-(--brand-ink)",
          )}
        >
          {children}
        </div>
      )}
      <div
        className={cn(
          TV_TONE.red,
          "flex shrink-0 items-center border-l-[0.14em] border-(--brand-ink)",
          "px-[1.5em]",
        )}
      >
        <TvClock className="text-[2.6em] font-bold" />
      </div>
    </header>
  );
}

/** Body wrapper for the single-purpose modes: one screenful, centered, no scroll. */
export function TvBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col overflow-hidden p-[2.5em]", className)}>
      {children}
    </div>
  );
}

export function TvEmpty({ text }: { text: string }) {
  return (
    <div
      className={`${TV_TONE.cream} ${TV_OUTLINE} font-display grid flex-1 place-items-center p-[2em] text-center text-[1.75em]`}
    >
      {text}
    </div>
  );
}
