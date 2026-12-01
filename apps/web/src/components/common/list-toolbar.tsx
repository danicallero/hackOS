"use client";

import { type FilterDefinition, FilterMenu } from "@/components/common/filter-menu";
import { PageToolbar } from "@/components/common/page-toolbar";
import { SearchField, type SearchFieldProps } from "@/components/common/search-field";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Canonical dense-list control row, derived from the audited Users composition. */
export function ListToolbar({
  search,
  filters,
  actions,
  actionsBeforeFilters = false,
  feedback,
  searchOwnRowWhenNarrow = false,
  scope,
}: {
  /** What the list shows (segmented tabs); leads the row and shares it with the actions. */
  scope?: React.ReactNode;
  search: SearchFieldProps;
  filters?: readonly FilterDefinition[];
  actions?: React.ReactNode;
  /** Puts the actions right after the search field, e.g. the button that submits it. */
  actionsBeforeFilters?: boolean;
  feedback?: React.ReactNode;
  /** In a narrow toolbar the search takes its own row so wide actions cannot shrink it (#1178). */
  searchOwnRowWhenNarrow?: boolean;
}) {
  const { t } = useLocale();
  const hasFilters = Boolean(filters?.length);
  if (scope) {
    // Tabs, search, filter and actions share one grid so the filter chips span the
    // full width below the tab row, and no extra row is spent on the actions.
    return (
      <div className="@container space-y-3">
        <PageToolbar
          label={t("pageDataControls")}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 @2xl:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
        >
          <div className="col-span-full row-start-1 flex min-w-0 items-start justify-between gap-2 @2xl:contents">
            <div className="min-w-0 max-w-full @2xl:col-start-1 @2xl:row-start-1 @2xl:self-center">
              {scope}
            </div>
            {actions && (
              <div className="shrink-0 @2xl:col-start-4 @2xl:row-start-1 @2xl:self-center">
                {actions}
              </div>
            )}
          </div>
          <SearchField
            {...search}
            className={cn(
              "col-start-1 row-start-2 @2xl:col-start-2 @2xl:row-start-1",
              !hasFilters && "col-span-full @2xl:col-span-1",
              search.className,
            )}
          />
          {hasFilters && (
            <FilterMenu
              filters={filters!}
              iconOnly
              className="contents"
              buttonClassName="col-start-2 row-start-2 @2xl:col-start-3 @2xl:row-start-1"
              chipsClassName="col-span-full row-start-3 flex flex-nowrap gap-2 overflow-x-auto overscroll-x-contain pb-1 @2xl:row-start-2"
            />
          )}
        </PageToolbar>
        {feedback}
      </div>
    );
  }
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
        searchOwnRowWhenNarrow &&
          hasFilters &&
          actions &&
          "@max-2xl:grid-cols-[auto_minmax(0,1fr)]",
      )}
    >
      <SearchField
        {...search}
        className={cn(searchOwnRowWhenNarrow && "@max-2xl:col-span-full", search.className)}
      />
      {actionsBeforeFilters && actions}
      {hasFilters && (
        <FilterMenu
          filters={filters!}
          iconOnly
          className="contents"
          chipsClassName={cn(
            "col-span-full row-start-2 flex flex-nowrap gap-2 overflow-x-auto overscroll-x-contain pb-1",
            searchOwnRowWhenNarrow && actions && "@max-2xl:row-start-3",
          )}
        />
      )}
      {!actionsBeforeFilters && actions}
    </PageToolbar>
  );
  return (
    <div className="@container space-y-3">
      {toolbar}
      {feedback}
    </div>
  );
}
