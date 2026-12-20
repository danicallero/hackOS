"use client";

import { CountChip } from "@/components/common/count-chip";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * T6 live console bar: what is being operated (a room, a screen), the live
 * figures, whether the live feed is connected, and the one state action. It stays
 * pinned while the lanes below scroll (docs/ui-standard.md §1).
 */
export function LiveBar({
  scope,
  connected,
  children,
  action,
  className,
  ...props
}: {
  /** The scope selector: room, screen or door. */
  scope?: React.ReactNode;
  /** `undefined` when the page has no live feed to report. */
  connected?: boolean;
  /** Inline live figures. */
  children?: React.ReactNode;
  /** The state action (Pause / Resume, Show on screens). */
  action?: React.ReactNode;
  className?: string;
  "data-judging-anchor"?: string;
}) {
  return (
    <div
      {...props}
      data-slot="live-bar"
      className={cn(
        "bg-background sticky top-0 z-20 flex min-h-14 items-center sm:flex-wrap gap-x-5 gap-y-2 border-y py-2",
        className,
      )}
    >
      {scope && <div className="min-w-0 sm:w-56">{scope}</div>}
      {children && <div className="min-w-0 flex-1">{children}</div>}
      {connected !== undefined && <ConnectionIndicator connected={connected} />}
      {action && <div className="ml-auto flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

/** A live feed's state: a steady green dot when connected, amber while it reconnects. */
export function ConnectionIndicator({ connected }: { connected: boolean }) {
  const { t } = useLocale();
  return (
    <span
      role="status"
      title={t(connected ? "live" : "liveReconnecting")}
      data-connected={connected}
      className="text-muted-foreground inline-flex shrink-0 items-center gap-1.5 text-sm whitespace-nowrap"
    >
      <span
        aria-hidden="true"
        className={cn("size-2 rounded-full", connected ? "bg-success" : "bg-warning")}
      />
      <span className="max-sm:sr-only">{t(connected ? "live" : "liveReconnecting")}</span>
    </span>
  );
}

/**
 * A T6 lane: a column of counted sections, each a hairline list of rows. No
 * card per item and no box around the lane.
 */
export function Lane({ children, className, ...props }: React.ComponentProps<"div">) {
  return (
    <div {...props} data-slot="lane" className={cn("flex min-h-0 flex-col gap-6", className)}>
      {children}
    </div>
  );
}

export function LaneSection({
  title,
  count,
  action,
  children,
  className,
  ...props
}: {
  title: string;
  count?: React.ReactNode;
  /** One control at the heading's end, such as a search toggle. */
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  "data-judging-anchor"?: string;
}) {
  return (
    <section {...props} className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex h-10 items-center justify-between gap-3 border-b">
        <h2 className="flex items-center gap-2 text-sm leading-5 font-semibold">
          {title}
          {count !== undefined && <CountChip>{count}</CountChip>}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
