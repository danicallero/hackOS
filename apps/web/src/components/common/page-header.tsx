"use client";

import { createContext, useContext } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { CountChip } from "@/components/common/count-chip";
import { HeaderActions, HeaderHostContext } from "@/components/common/header-actions";
import { PageTitle } from "@/components/common/page-title";
import { ContainedStatusContext } from "@/components/common/status-badge";
import { useStickyTop } from "@/components/common/sticky-top";
import { useCompactActions } from "@/hooks/use-compact-actions";
import { cn } from "@/lib/utils";

/** The way back above a record that has no title row: it clears the phone's sidebar control. */
export function BackRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-control flex-wrap items-center justify-between gap-3 max-md:pl-(--shell-trigger-room)">
      {children}
    </div>
  );
}

/** Descriptions are only for policy or risk copy. */
/** The way back a shell gives a page that names none, where there is no sidebar to leave by. */
export const DefaultBack = createContext<React.ReactNode>(undefined);

export function PageHeader({
  context: ownContext,
  leading,
  title,
  richTitle,
  tabTitle,
  narrowTitle,
  count,
  state,
  titleControl,
  meta,
  description,
  primaryAction,
  secondaryActions,
  nav,
  className,
  headingLevel = 1,
  reserveNavigation = true,
}: {
  context?: React.ReactNode;
  /**
   * Its picture is `size-header-mark` or larger. Never a page action; the only control it may hold is a
   * menu that edits that image.
   */
  leading?: React.ReactNode;
  title: string;
  /** The same words as `title` with links in them: a sentence that names people and things. */
  richTitle?: React.ReactNode;
  tabTitle?: string;
  narrowTitle?: string;
  /** Design specimens use h2; destinations keep the h1. */
  headingLevel?: 1 | 2;
  /** Narrow screens leave room for the sidebar trigger; public pages have none. */
  reserveNavigation?: boolean;
  /** docs/design/ui-standard.md §3 */
  count?: number;
  /** The record's status, on the title's line after its last word (docs/design/ui-standard.md §3). */
  state?: React.ReactNode;
  /** A control that changes what the title names; a status goes in `state`. */
  titleControl?: React.ReactNode;
  /** Identity metadata (email, badge id), not a description. */
  meta?: React.ReactNode;
  description?: string;
  primaryAction?: React.ReactNode;
  /** At most two; the rest go in a `⋯` menu passed as the last one. */
  secondaryActions?: React.ReactNode;
  nav?: React.ReactNode;
  className?: string;
}) {
  const defaultBack = useContext(DefaultBack);
  const context = ownContext ?? defaultBack;
  const hosted = useContext(HeaderHostContext) !== undefined;
  const actionsRow = useCompactActions<HTMLDivElement>();
  const sticky = useStickyTop<HTMLElement>();
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const actionContent = (primaryAction || secondaryActions) && (
    <>
      {secondaryActions}
      {primaryAction}
    </>
  );

  // Under a shared header this is one of its views, which already names the page.
  if (hosted) {
    return (
      <>
        <h2 className="sr-only">{title}</h2>
        {actionContent && <HeaderActions>{actionContent}</HeaderActions>}
      </>
    );
  }

  // On phones only the title row makes room for the sidebar control: what goes under the title takes
  // the whole width, below the actions too.
  // Past the arrow, so the line starts where the title does.
  const underTitle =
    !leading &&
    cn("max-md:order-last max-md:basis-full", context && "md:pl-(--shell-trigger-room)");
  // docs/design/ui-standard.md §1: beside an avatar or logo, the sidebar control and the way back crowd a
  // phone's title row, so they form a bar above it, shared with the page's actions.
  const backRow = Boolean(leading && context);
  const titleBlock = cn(
    "type-page-title min-w-0 text-balance max-md:wrap-anywhere md:wrap-break-word",
    // The first of two lines stays level with the buttons beside it.
    !leading &&
      (state || count === undefined) &&
      "max-md:min-h-control max-md:pt-[calc((var(--control-height-default)-var(--line-height-page-title))/2)]",
  );
  const heading = (
    <Heading data-view-title={tabTitle} className={state ? "inline" : titleBlock}>
      {narrowTitle ? (
        <>
          <span className="lg:hidden">{narrowTitle}</span>
          <span className="max-lg:hidden">{title}</span>
        </>
      ) : (
        (richTitle ?? title)
      )}
    </Heading>
  );
  const titleRow = (
    <div
      ref={actionsRow}
      className={cn(
        "group/title min-h-control gap-(--space-within-section)",
        backRow
          ? "grid grid-cols-[minmax(min-content,1fr)_auto] items-start md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center md:gap-x-(--space-related)"
          : "flex items-start justify-between max-md:flex-wrap max-md:gap-x-2 max-md:gap-y-1",
      )}
    >
      {headingLevel === 1 && <PageTitle title={tabTitle ?? title} />}
      {backRow && (
        <div
          className={cn(
            // The arrow, not its touch target, lines up with the picture under it.
            "flex min-h-control items-center max-md:-ms-2",
            reserveNavigation && "max-md:pl-(--shell-trigger-room)",
          )}
        >
          {context}
        </div>
      )}
      <div
        className={cn(
          "relative flex min-w-0 gap-(--space-related) md:pl-0",
          leading ? "items-center" : "items-start",
          leading ? !backRow && "max-md:flex-1" : "max-md:contents",
          backRow && "max-md:order-last max-md:col-span-2",
          reserveNavigation && leading && !backRow && "max-md:pl-(--shell-trigger-room)",
        )}
      >
        {/* docs/design/ui-standard.md §1 */}
        {leading && (
          <div data-slot="header-mark" className="shrink-0">
            {leading}
          </div>
        )}
        <div
          className={cn(
            "min-w-0",
            !leading && "max-md:contents md:space-y-1",
            backRow && "max-md:flex-1",
          )}
        >
          <div
            className={cn(
              "heading-row min-h-(--line-height-page-title) flex flex-wrap items-center gap-(--space-related)",
              !leading && reserveNavigation && "max-md:min-h-control",
              !leading && "md:min-h-control",
              !leading && "max-md:min-w-0 max-md:flex-1",
              !leading && reserveNavigation && "max-md:pl-(--shell-trigger-room)",
            )}
          >
            {/* docs/design/ui-standard.md §3: no page spends a row on the way back. */}
            {/* One group, so a long title wraps beside the arrow instead of dropping under it. */}
            <div
              className={cn(
                "flex min-w-0 gap-(--space-related)",
                context && !leading
                  ? // The arrow's touch target already holds the space on both sides of it.
                    "items-start *:min-h-control max-md:-ms-2 max-md:gap-0 md:*:content-center"
                  : "items-center",
              )}
            >
              {!leading && context}
              {state ? (
                <div data-slot="title-line" className={titleBlock}>
                  {heading}
                  {count !== undefined && (
                    <>
                      <span className="title-gap"> </span>
                      <CountChip>{count}</CountChip>
                    </>
                  )}
                  <span className="title-gap"> </span>
                  <span data-slot="page-status">
                    <ContainedStatusContext value={true}>{state}</ContainedStatusContext>
                  </span>
                </div>
              ) : count !== undefined ? (
                <div className="heading-pair">
                  {heading}
                  <CountChip>{count}</CountChip>
                </div>
              ) : (
                heading
              )}
              {titleControl && (
                <div
                  className={cn(
                    "flex min-h-control items-center",
                    context && !leading && "max-md:ms-(--space-related)",
                  )}
                >
                  {titleControl}
                </div>
              )}
            </div>
          </div>
          {meta && (
            <div
              className={cn(
                "flex flex-wrap items-center gap-x-4 gap-y-1 [&_[data-tone]]:text-xs",
                underTitle,
              )}
            >
              {meta}
            </div>
          )}
          {description && (
            <p className={cn("max-w-prose text-muted-foreground text-pretty text-sm", underTitle)}>
              {description}
            </p>
          )}
        </div>
      </div>
      {actionContent && (
        <ActionGroup
          className={cn(
            "empty:hidden shrink-0 max-md:group-data-stacked/title:basis-full md:justify-end",
            leading && "md:self-center",
            backRow && "max-md:justify-end",
          )}
        >
          {actionContent}
        </ActionGroup>
      )}
    </div>
  );

  // docs/design/ui-standard.md §1
  return (
    <header
      {...sticky}
      data-slot="page-header"
      data-views={nav ? "" : undefined}
      className={cn(nav && "mb-4 space-y-3", className)}
    >
      {titleRow}
      {nav}
    </header>
  );
}
