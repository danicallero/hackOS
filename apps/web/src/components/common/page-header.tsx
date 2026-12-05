import { ActionGroup } from "@/components/common/action-group";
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
  actions,
  nav,
  className,
  headingLevel = 1,
  reserveNavigation = true,
}: {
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
  secondaryActions?: React.ReactNode;
  /**
   * Sibling-route navigation of the section. Sits on the title's row from md up
   * (and below it on narrow screens) so it does not cost a row of its own.
   */
  nav?: React.ReactNode;
  /** @deprecated Prefer primaryAction and secondaryActions to make priority explicit. */
  actions?: React.ReactNode;
  className?: string;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const actionContent =
    primaryAction || secondaryActions ? (
      <>
        {secondaryActions}
        {primaryAction}
      </>
    ) : (
      actions
    );

  return (
    <header
      className={cn(
        "flex min-h-(--control-height-default) flex-col gap-(--space-within-section) md:flex-row md:justify-between",
        nav ? "md:items-center" : "md:items-start",
        className,
      )}
    >
      {headingLevel === 1 && <PageTitle title={tabTitle ?? title} />}
      <div
        className={cn(
          "relative flex min-w-0 items-start gap-(--space-related) md:pl-0",
          aside && "md:flex-1",
          // The sidebar control sits beside a shell notice when one is shown, not over the title.
          reserveNavigation && "pl-12 group-has-[[data-shell-notice]]/shell:pl-0 md:pl-0",
        )}
      >
        {leading && <div className="shrink-0">{leading}</div>}
        <div className={cn("min-w-0 space-y-1", aside && "flex-1")}>
          {context && <div className="type-meta">{context}</div>}
          <div
            className={cn(
              "heading-row min-h-(--line-height-page-title) flex flex-wrap items-center gap-(--space-related)",
              // Centre the title on the floating sidebar control beside it (a touch-sized target on phones).
              reserveNavigation &&
                "max-md:min-h-(--control-height-compact) max-md:group-has-[[data-shell-notice]]/shell:min-h-(--line-height-page-title)",
            )}
          >
            <Heading className="type-page-title text-balance">{title}</Heading>
            {aside && (
              <div
                className={cn(
                  "ml-auto flex items-center gap-2",
                  // On phones the actions share the floating sidebar control's row.
                  context && reserveNavigation && "max-md:absolute max-md:top-0 max-md:right-0",
                )}
              >
                {aside}
              </div>
            )}
          </div>
          {(state || meta) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {state}
              {meta}
            </div>
          )}
          {description && (
            <p className="max-w-prose text-muted-foreground text-pretty text-sm">{description}</p>
          )}
        </div>
        {mobileAction && <div className="ml-auto shrink-0 md:hidden">{mobileAction}</div>}
      </div>
      {nav && <div className="min-w-0 md:mr-auto md:ml-4">{nav}</div>}
      {actionContent && (
        <ActionGroup className="md:shrink-0 md:justify-end">{actionContent}</ActionGroup>
      )}
    </header>
  );
}
