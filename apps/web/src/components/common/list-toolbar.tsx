"use client";

import { type FilterDefinition, FilterMenu } from "@/components/common/filter-menu";
import { PageToolbar } from "@/components/common/page-toolbar";
import { SearchField, type SearchFieldProps } from "@/components/common/search-field";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const FILTER_CHIPS =
  "col-span-full min-w-0 flex flex-nowrap gap-2 overflow-x-auto overscroll-x-contain px-1 py-1 [&>button]:shrink-0";

/** Canonical dense-list control row, derived from the audited Users composition. */
export function ListToolbar({
  search,
  filters,
  actions,
  actionsBeforeFilters = false,
  feedback,
  stackActionsWhenNarrow = false,
  scope,
  scopeSelector,
}: {
  /** What the list shows (segmented tabs); leads the row and shares it with the actions. */
  scope?: React.ReactNode;
  /** A compact selector for the scope (e.g. a wave); shares the search row so the toolbar stays at two rows. */
  scopeSelector?: React.ReactNode;
  search: SearchFieldProps;
  filters?: readonly FilterDefinition[];
  actions?: React.ReactNode;
  /** Puts the actions right after the search field, e.g. the button that submits it. */
  actionsBeforeFilters?: boolean;
  feedback?: React.ReactNode;
  /** Moves wide trailing actions below search and filters when the toolbar is narrow. */
  stackActionsWhenNarrow?: boolean;
}) {
  const { t } = useLocale();
  const hasFilters = Boolean(filters?.length);
  if (scope) {
    // Tabs, search, filter and actions share one grid so the filter chips span the
    // full width below the tab row, and no extra row is spent on the actions.
    return (
      <div data-slot="list-toolbar" className="@container space-y-3">
        <PageToolbar
          label={t("pageDataControls")}
          className={cn(
            "grid items-center gap-2",
            scopeSelector
              ? "grid-cols-[auto_minmax(0,1fr)_auto] @2xl:grid-cols-[auto_auto_minmax(0,1fr)_auto_auto]"
              : actions
                ? "grid-cols-[minmax(0,1fr)_auto] @2xl:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
                : "grid-cols-[minmax(0,1fr)_auto] @2xl:grid-cols-[auto_minmax(0,1fr)_auto]",
          )}
        >
          <div className="col-span-full row-start-1 flex min-w-0 items-start justify-between gap-2 @2xl:contents">
            <div className="min-w-0 max-w-full @2xl:col-start-1 @2xl:row-start-1 @2xl:self-center">
              {scope}
            </div>
            {actions && (
              <div
                className={cn(
                  "shrink-0 @2xl:row-start-1 @2xl:self-center",
                  scopeSelector ? "@2xl:col-start-5" : "@2xl:col-start-4",
                )}
              >
                {actions}
              </div>
            )}
          </div>
          {scopeSelector && (
            <div className="col-start-1 row-start-2 min-w-0 @2xl:col-start-2 @2xl:row-start-1">
              {scopeSelector}
            </div>
          )}
          <SearchField
            {...search}
            className={cn(
              scopeSelector
                ? "col-start-2 row-start-2 @2xl:col-start-3 @2xl:row-start-1"
                : "col-start-1 row-start-2 @2xl:col-start-2 @2xl:row-start-1",
              !hasFilters && !scopeSelector && "col-span-full @2xl:col-span-1",
              search.className,
            )}
          />
          {hasFilters && (
            <FilterMenu
              filters={filters!}
              iconOnly
              className="contents"
              buttonClassName={
                scopeSelector
                  ? "col-start-3 row-start-2 @2xl:col-start-4 @2xl:row-start-1"
                  : "col-start-2 row-start-2 @2xl:col-start-3 @2xl:row-start-1"
              }
              chipsClassName={cn(FILTER_CHIPS, "row-start-3 @2xl:row-start-2")}
            />
          )}
        </PageToolbar>
        {feedback}
      </div>
    );
  }
  const stackActions = Boolean(actions && stackActionsWhenNarrow);
  const trailingActions = stackActions ? (
    <div className="contents @max-2xl:order-last @max-2xl:col-span-full @max-2xl:flex @max-2xl:justify-end">
      {actions}
    </div>
  ) : (
    actions
  );
  const toolbar = (
    <PageToolbar
      label={t("pageDataControls")}
      className={cn(
        "grid items-center gap-2",
        hasFilters && actions
          ? "grid-cols-[minmax(0,1fr)_auto_auto]"
          : hasFilters || actions
            ? "grid-cols-[minmax(0,1fr)_auto]"
            : "grid-cols-1",
        stackActions &&
          (hasFilters ? "@max-2xl:grid-cols-[minmax(0,1fr)_auto]" : "@max-2xl:grid-cols-1"),
      )}
    >
      <SearchField {...search} />
      {actionsBeforeFilters && trailingActions}
      {hasFilters && (
        <FilterMenu
          filters={filters!}
          iconOnly
          className="contents"
          chipsClassName={cn(FILTER_CHIPS, "row-start-2")}
        />
      )}
      {!actionsBeforeFilters && trailingActions}
    </PageToolbar>
  );
  return (
    <div data-slot="list-toolbar" className="@container space-y-3">
      {toolbar}
      {feedback}
    </div>
  );
}
