"use client";

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { createContext, useContext } from "react";
import { EventLockup } from "@/components/common/brand";
import type { PublicAnnouncement } from "@/components/public/public-types";
import { useNow } from "@/hooks/use-now";
import { useTvScale } from "@/hooks/use-tv-scale";
import { cn } from "@/lib/utils";
import { EmbeddedAnnouncement } from "./embedded-announcement";
import { TV_OUTLINE, TV_TONE } from "./tv-blocks";

/**
 * H41: nobody can scroll a TV, and views size in `em` because rem stays pinned to the browser root.
 */
import { TvMark } from "./tv-mark";
import { TvVisitor } from "./tv-visitor";

/** The widest header (lockup, mode title, countdown, clock) needs this much on one row. */
const ONE_ROW_HEADER_EM = 100;

const TvStackedHeader = createContext(false);
const TvAnnouncement = createContext<PublicAnnouncement | undefined>(undefined);

export function TvScreen({
  children,
  className,
  announcement,
  fill = false,
}: {
  children: React.ReactNode | ((layout: { portrait: boolean }) => React.ReactNode);
  className?: string;
  announcement?: PublicAnnouncement;
  /** For the TV control page's draft preview. */
  fill?: boolean;
}) {
  const { ref, scale, width, portrait } = useTvScale();
  return (
    <div
      ref={ref}
      className={cn(
        "bg-background text-foreground overflow-hidden",
        fill ? "h-full w-full" : "h-dvh w-dvw",
      )}
    >
      {/* globals.css fixes body line-height at 1.25rem, which would overlap large `em` text. */}
      <div
        style={{ fontSize: `${scale * 16}px` }}
        className={cn("flex h-full w-full flex-col overflow-hidden leading-[1.35]", className)}
      >
        <TvStackedHeader value={width / (scale * 16) < ONE_ROW_HEADER_EM}>
          <TvAnnouncement value={announcement}>
            {typeof children === "function" ? children({ portrait }) : children}
          </TvAnnouncement>
        </TvStackedHeader>
      </div>
    </div>
  );
}

// The display device's own clock, always 24 h, not the event zone.
const clockFormatter = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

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

export function TvHeader({
  title,
  icon: Icon,
  eventName,
  children,
}: {
  title?: string;
  icon?: PhosphorIcon;
  eventName?: string | null;
  children?: React.ReactNode;
}) {
  const announcement = useContext(TvAnnouncement);
  return (
    <>
      {/* A cream line, or the bar would melt into a view that starts with an ink block. */}
      <header className="flex shrink-0 flex-wrap items-stretch border-b-[0.14em] border-(--brand-cream) bg-(--brand-ink)">
        {/* The same height in every mode; only a label wrapped for reduced motion grows it. */}
        <div
          className={cn(
            TV_TONE.ink,
            "flex min-h-[6em] min-w-0 flex-1 items-center gap-[1em]",
            "px-[1.5em]",
          )}
        >
          <EventLockup className="h-[3.4em] shrink-0" />
          <TvMark />
          <span className="sr-only">{eventName}</span>
          <TvVisitor />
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
        {children}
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
      {announcement && <EmbeddedAnnouncement announcement={announcement} />}
    </>
  );
}

/** Whether the countdown has a row of its own. */
export const useStackedHeader = () => useContext(TvStackedHeader);

/** Takes its own row when the screen is too narrow for one. */
export function TvHeaderCountdown({ children }: { children: React.ReactNode }) {
  const stacked = useStackedHeader();
  return (
    <div
      className={cn(
        TV_TONE.yellow,
        "flex shrink-0 flex-col border-(--brand-ink)",
        stacked
          ? "order-last min-h-[7.6em] w-full border-t-[0.14em]"
          : "min-h-[6em] max-w-[44em] min-w-[34em] border-l-[0.14em]",
      )}
    >
      {children}
    </div>
  );
}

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
