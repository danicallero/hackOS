"use client";

import { CountChip } from "@/components/common/count-chip";
import { InlineEmptyScope } from "@/components/common/empty-state";
import { StatusBadge } from "@/components/common/status-badge";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** docs/ui-standard.md §1, T6 */
export function LiveBar({
  scope,
  connected,
  hasConnected = true,
  children,
  action,
  className,
  ...props
}: {
  scope?: React.ReactNode;
  /** `undefined` when the page has no live feed. */
  connected?: boolean;
  /** Avoids a reconnection state before the first successful connection. */
  hasConnected?: boolean;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  "data-judging-anchor"?: string;
}) {
  return (
    <div
      {...props}
      data-slot="live-bar"
      className={cn(
        "bg-background sticky top-(--sticky-top-offset) z-sticky flex min-h-14 flex-wrap items-center gap-x-(--space-within-section) gap-y-2 border-b py-2",
        className,
      )}
    >
      {scope && <div className="min-w-0 sm:w-56">{scope}</div>}
      {children && <div className="min-w-0 flex-1 max-sm:min-w-28">{children}</div>}
      {connected !== undefined && hasConnected && <ConnectionIndicator connected={connected} />}
      {action && (
        <div className="ml-auto flex shrink-0 items-center gap-2 max-md:basis-full max-md:justify-between">
          {action}
        </div>
      )}
    </div>
  );
}

export function ConnectionIndicator({
  connected,
  hasConnected = true,
}: {
  connected: boolean;
  hasConnected?: boolean;
}) {
  const { t } = useLocale();
  if (!hasConnected) return null;
  return (
    <span role="status" data-connected={connected} className="inline-grid shrink-0">
      {/* Both words share a cell, so losing the connection never moves the bar. */}
      {[true, false].map((state) => (
        <StatusBadge
          key={String(state)}
          tone={state ? "success" : "warning"}
          className={cn(
            "col-start-1 row-start-1 whitespace-nowrap",
            state !== connected && "invisible",
          )}
        >
          {t(state ? "live" : "liveReconnecting")}
        </StatusBadge>
      ))}
    </span>
  );
}

/** No card per item and no box around the lane. */
export function Lane({ children, className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      {...props}
      data-slot="lane"
      className={cn("flex min-h-0 flex-col gap-(--space-within-section)", className)}
    >
      {children}
    </div>
  );
}

/**
 * Lanes side by side, each a direct child with two sections. The lanes of a row share its rows, so
 * their second headings stay level whatever the first sections hold.
 */
export function LaneGrid({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-x-(--column-gap) gap-y-(--page-section-gap) *:row-span-2 *:grid *:min-w-0 *:grid-rows-subgrid *:gap-y-(--space-within-section)",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function LaneSection({
  title,
  count,
  action,
  headingLevel = 2,
  children,
  className,
  ...props
}: {
  title: string;
  count?: React.ReactNode;
  headingLevel?: 2 | 3 | 4;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  "data-judging-anchor"?: string;
}) {
  const Heading = headingLevel === 2 ? "h2" : headingLevel === 3 ? "h3" : "h4";
  return (
    <section {...props} className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex h-10 items-center justify-between gap-3 border-b">
        <Heading className="heading-pair type-subheading">
          {title}
          {count !== undefined && <CountChip>{count}</CountChip>}
        </Heading>
        {action}
      </div>
      <InlineEmptyScope>{children}</InlineEmptyScope>
    </section>
  );
}
