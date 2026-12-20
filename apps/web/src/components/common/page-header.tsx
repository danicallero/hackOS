"use client";

import { useContext } from "react";
import { ActionGroup } from "@/components/common/action-group";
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
  state,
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
  /** The record's way back (a `BackLink`). Its row is kept empty on every page so the title never moves. */
  context?: React.ReactNode;
  /**
   * Visual identity for record pages (an avatar, a logo). Never a page action;
   * the only control it may hold is a menu that edits that same image.
   */
  leading?: React.ReactNode;
  title: string;
  /** Use the active destination when sibling screens share a visible heading. */
  tabTitle?: string;
  /** Embedded design specimens use h2; destinations always keep the default h1. */
  headingLevel?: 1 | 2;
  /** Narrow screens leave room for the app's sidebar trigger; public pages have none. */
  reserveNavigation?: boolean;
  /** Record state; leads the line under the title, ahead of `meta`, never beside the title. */
  state?: React.ReactNode;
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
  /**
   * Sibling-route navigation of the section. Sits on the title's row from md up
   * (and below it on narrow screens) so it does not cost a row of its own.
   */
  nav?: React.ReactNode;
  className?: string;
}) {
  const hosted = useContext(HeaderHostContext) !== undefined;
  const contextBelowTitle = Boolean(context && reserveNavigation);
  // docs/ui-standard.md §3: every destination keeps the context row so the h1 sits at one height.
  const reserveContext = headingLevel === 1;
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const actionContent = (primaryAction || secondaryActions) && (
    <>
      {secondaryActions}
      {primaryAction}
    </>
  );
  // Beside the title from md up, controls line up with the title row, not the context row above it.
  const besideTitle = reserveContext && "md:mt-[calc(var(--line-height-meta)+0.25rem)]";

  // Under a shared header this is one of its views: that header already names the page.
  if (hosted) {
    return (
      <>
        <h2 className="sr-only">{title}</h2>
        {actionContent && <HeaderActions>{actionContent}</HeaderActions>}
      </>
    );
  }

  return (
    <header
      className={cn(
        "flex min-h-(--control-height-default) flex-col gap-(--space-within-section) md:flex-row md:justify-between",
        // A narrow content column gives the navigation its own row instead of squeezing the title.
        nav ? "@container md:flex-wrap md:items-start" : "md:items-start",
        className,
      )}
    >
      {headingLevel === 1 && <PageTitle title={tabTitle ?? title} />}
      <div
        className={cn(
          "relative flex min-w-0 items-start gap-(--space-related) md:pl-0",
          aside && "md:flex-1",
          nav && "md:shrink-0",
          contextBelowTitle &&
            "max-md:grid max-md:grid-cols-[auto_minmax(0,1fr)_auto] max-md:gap-x-0 max-md:gap-y-2",
          // The sidebar control sits beside a shell notice when one is shown, not over the title.
          reserveNavigation && "pl-12 group-has-[[data-shell-notice]]/shell:pl-0 md:pl-0",
        )}
      >
        {leading && (
          <div
            className={cn(
              "shrink-0",
              contextBelowTitle && "max-md:col-start-1 max-md:row-start-1 max-md:mr-2",
            )}
          >
            {leading}
          </div>
        )}
        <div
          className={cn(
            "min-w-0 space-y-1",
            aside && "flex-1",
            contextBelowTitle && "max-md:contents",
          )}
        >
          {(context || reserveContext) && (
            <div
              aria-hidden={context ? undefined : true}
              className={cn(
                "type-meta flex min-h-(--line-height-meta) items-center",
                !context && reserveNavigation && "max-md:hidden",
                contextBelowTitle &&
                  "max-md:col-span-full max-md:row-start-2 max-md:-ml-13 max-md:sm:-ml-15 max-md:group-has-[[data-shell-notice]]/shell:-ml-1 max-md:sm:group-has-[[data-shell-notice]]/shell:-ml-3",
              )}
            >
              {context}
            </div>
          )}
          <div
            className={cn(
              "heading-row min-h-(--line-height-page-title) flex flex-wrap items-center gap-(--space-related)",
              contextBelowTitle &&
                "max-md:col-start-2 max-md:row-start-1 max-md:m-0 max-md:min-w-0 max-md:flex-nowrap",
              // Centre the title on the floating sidebar control beside it (a touch-sized target on phones).
              reserveNavigation &&
                "max-md:min-h-(--control-height-compact) max-md:group-has-[[data-shell-notice]]/shell:min-h-(--line-height-page-title)",
              reserveContext && "md:min-h-(--control-height-default)",
            )}
          >
            <Heading
              className={cn(
                "type-page-title text-balance",
                contextBelowTitle && "max-md:min-w-0 max-md:wrap-anywhere",
              )}
            >
              {title}
            </Heading>
            {aside && (
              <div
                className={cn(
                  "ml-auto flex items-center gap-2",
                  contextBelowTitle && "max-md:shrink-0 max-md:self-start",
                )}
              >
                {aside}
              </div>
            )}
          </div>
          {(state || meta) && (
            <div
              className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-1",
                contextBelowTitle && "max-md:col-span-full",
              )}
            >
              {state}
              {meta}
            </div>
          )}
          {description && (
            <p
              className={cn(
                "max-w-prose text-muted-foreground text-pretty text-sm",
                contextBelowTitle && "max-md:col-span-full",
              )}
            >
              {description}
            </p>
          )}
        </div>
        {mobileAction && (
          <div
            className={cn(
              "ml-auto shrink-0 md:hidden",
              contextBelowTitle && "col-start-3 row-start-1 ml-2",
            )}
          >
            {mobileAction}
          </div>
        )}
      </div>
      {nav && (
        <div
          className={cn(
            "min-w-0 md:mr-auto md:ml-4 md:@max-4xl:order-last md:@max-4xl:ml-0 md:@max-4xl:basis-full",
            besideTitle,
            "md:@max-4xl:mt-0",
          )}
        >
          {nav}
        </div>
      )}
      {actionContent && (
        <ActionGroup className={cn("md:shrink-0 md:justify-end", besideTitle)}>
          {actionContent}
        </ActionGroup>
      )}
    </header>
  );
}
