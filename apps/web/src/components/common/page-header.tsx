"use client";

import { useContext } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { CountChip } from "@/components/common/count-chip";
import { HeaderActions, HeaderHostContext } from "@/components/common/header-actions";
import { PageTitle } from "@/components/common/page-title";
import { cn } from "@/lib/utils";

/**
 * Title-first page hierarchy for authenticated screens. Descriptions are for
 * exceptional policy or risk copy; actions expose their priority explicitly.
 */
export function PageHeader({
  context,
  leading,
  title,
  tabTitle,
  narrowTitle,
  count,
  state,
  titleState,
  aside,
  meta,
  description,
  primaryAction,
  mobileAction,
  secondaryActions,
  nav,
  className,
  headingLevel = 1,
  reserveNavigation = true,
}: {
  /** The record's way back (a `BackLink`), drawn as an arrow at the start of the title row. */
  context?: React.ReactNode;
  /**
   * Visual identity for record pages (an avatar, a logo). Never a page action;
   * the only control it may hold is a menu that edits that same image.
   */
  leading?: React.ReactNode;
  title: string;
  /** Use the active destination when sibling screens share a visible heading. */
  tabTitle?: string;
  /** Replaces the title below lg, where a settings section page names the open section. */
  narrowTitle?: string;
  /** Embedded design specimens use h2; destinations always keep the default h1. */
  headingLevel?: 1 | 2;
  /** Narrow screens leave room for the app's sidebar trigger; public pages have none. */
  reserveNavigation?: boolean;
  /** How many records the page lists, as a `CountChip` beside the title (docs/ui-standard.md §3). */
  count?: number;
  /** Record state; leads the line under the title, ahead of `meta`. */
  state?: React.ReactNode;
  /** State displayed immediately after the title. */
  titleState?: React.ReactNode;
  /**
   * A status capsule anchored to the header's trailing edge, level with the title.
   * Only a capsule: bare text beside a title reads as stray, so use `state` for that.
   */
  aside?: React.ReactNode;
  /** Identity metadata under the title (email, badge id) — not a description. */
  meta?: React.ReactNode;
  description?: string;
  primaryAction?: React.ReactNode;
  /** Optional trailing action in the narrow title row, aligned with the sidebar control. */
  mobileAction?: React.ReactNode;
  /** At most two; the rest go in a `⋯` menu passed here as the last one. */
  secondaryActions?: React.ReactNode;
  /** The page's sibling views: an `UnderlineNav`, under the title row. */
  nav?: React.ReactNode;
  className?: string;
}) {
  const hosted = useContext(HeaderHostContext) !== undefined;
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const actionContent = (primaryAction || secondaryActions) && (
    <>
      {secondaryActions}
      {primaryAction}
    </>
  );

  // Under a shared header this is one of its views: that header already names the page.
  if (hosted) {
    return (
      <>
        <h2 className="sr-only">{title}</h2>
        {actionContent && <HeaderActions>{actionContent}</HeaderActions>}
      </>
    );
  }

  // On phones only the title row makes room for the sidebar control; the lines under it
  // return to the page's left edge, where the actions and content start.
  const underTrigger = reserveNavigation && !leading && "max-md:-ml-(--shell-trigger-room)";
  const heading = (
    <Heading className={cn("type-page-title min-w-0 text-balance max-md:wrap-anywhere")}>
      {narrowTitle ? (
        <>
          <span className="lg:hidden">{narrowTitle}</span>
          <span className="max-lg:hidden">{title}</span>
        </>
      ) : (
        title
      )}
    </Heading>
  );
  const titleRow = (
    <div
      className={cn(
        "flex min-h-control flex-col gap-(--space-within-section) md:flex-row md:items-start md:justify-between",
      )}
    >
      {headingLevel === 1 && <PageTitle title={tabTitle ?? title} />}
      <div
        className={cn(
          "relative flex min-w-0 items-start gap-(--space-related) md:pl-0",
          aside && "md:flex-1",
          // The shell puts the phone's sidebar control at the start of this row.
          reserveNavigation && "max-md:pl-(--shell-trigger-room)",
        )}
      >
        {/* docs/ui-standard.md §1: the way back starts the title row, ahead of a record's picture. */}
        {leading && context && (
          <div className="flex min-h-control shrink-0 items-center">{context}</div>
        )}
        {leading && <div className={cn("shrink-0")}>{leading}</div>}
        <div className={cn("min-w-0 space-y-1", aside && "flex-1")}>
          <div
            className={cn(
              "heading-row min-h-(--line-height-page-title) flex flex-wrap items-center gap-(--space-related)",
              // On phones, centre the title on the sidebar button beside it (a touch-sized target).
              reserveNavigation && "max-md:min-h-control",
              "md:min-h-control",
            )}
          >
            {/* docs/ui-standard.md §3: the way back shares the title's row, so no page spends a row on it. */}
            {!leading && context}
            {count !== undefined ? (
              <div className="heading-pair">
                {heading}
                {/* Digits share the title's baseline; the pill hangs below it so the pair keeps the title's height. */}
                <CountChip className="heading-pair-count -mb-1.5">{count}</CountChip>
              </div>
            ) : (
              heading
            )}
            {titleState}
            {aside && <div className={cn("ml-auto flex items-center gap-2")}>{aside}</div>}
          </div>
          {(state || meta) && (
            <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1", underTrigger)}>
              {state}
              {meta}
            </div>
          )}
          {description && (
            <p
              className={cn("max-w-prose text-muted-foreground text-pretty text-sm", underTrigger)}
            >
              {description}
            </p>
          )}
        </div>
        {mobileAction && <div className={cn("ml-auto shrink-0 md:hidden")}>{mobileAction}</div>}
      </div>
      {actionContent && (
        <ActionGroup className="md:shrink-0 md:justify-end">{actionContent}</ActionGroup>
      )}
    </div>
  );

  // docs/ui-standard.md §1: title row 36, 12 px, then the views (40 px) across the canvas.
  return (
    <header
      data-slot="page-header"
      data-views={nav ? "" : undefined}
      className={cn(nav && "mb-4 space-y-3", className)}
    >
      {titleRow}
      {nav}
    </header>
  );
}
