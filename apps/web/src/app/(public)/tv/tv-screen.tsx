"use client";

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Brand } from "@/components/common/brand";
import { useNow } from "@/hooks/use-now";
import { useTvScale } from "@/hooks/use-tv-scale";
import { cn } from "@/lib/utils";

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

// Intentionally the display device's own clock and locale, not the event zone: a TV
// header tells the room what time its screen thinks it is.
const clockFormatter = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

/** Wall clock, shared by every TV header. Ticks on the minute, not the second. */
function TvClock({ className }: { className?: string }) {
  const now = new Date(useNow(30_000));
  return (
    <time className={cn("font-mono tabular-nums", className)} dateTime={now.toISOString()}>
      {clockFormatter.format(now)}
    </time>
  );
}

/**
 * Standard header: who we are on the left, what this screen is plus the time
 * on the right. `eventName` replaces the product wordmark when the organizer
 * has named the event — on a venue wall the hackathon's name is the useful one.
 */
export function TvHeader({
  title,
  icon: Icon,
  eventName,
  compact = false,
}: {
  title?: string;
  icon?: PhosphorIcon;
  eventName?: string | null;
  /** Rooms fit their dense card grid with a slightly shorter version of the
   * same bar; the information and hierarchy never change between modes. */
  compact?: boolean;
}) {
  return (
    <header
      className={cn(
        // A narrow screen puts the title and clock on their own line rather than cut the event name.
        "flex shrink-0 flex-wrap items-center justify-between gap-x-[1.5em] gap-y-[0.5em] border-b",
        compact ? "px-[1.5em] py-[0.8em]" : "px-[2.5em] py-[1.5em]",
      )}
    >
      {eventName ? (
        <span className="line-clamp-2 min-w-[10em] flex-1 text-[1.5em] font-semibold">
          {eventName}
        </span>
      ) : (
        <Brand className="text-[1.25em]" />
      )}
      <div className="flex shrink-0 items-center gap-[1em]">
        {title && (
          <div className="flex items-center gap-[0.5em]">
            {Icon && <Icon className="size-[1.5em] shrink-0" aria-hidden="true" />}
            <h1 className="text-[1.75em] font-semibold text-balance">{title}</h1>
          </div>
        )}
        <TvClock className="shrink-0 text-[1.5em] font-semibold" />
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
    <div className="text-muted-foreground grid flex-1 place-items-center rounded-[0.75em] border p-[2em] text-center text-[1.75em]">
      {text}
    </div>
  );
}
