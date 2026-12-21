"use client";

import { type FilterDefinition, FilterMenu } from "@/components/common/filter-menu";
import { PageToolbar } from "@/components/common/page-toolbar";
import { SearchField, type SearchFieldProps } from "@/components/common/search-field";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface ListSelection {
  count: number;
  /** Bulk actions for the selected rows; outline buttons. */
  actions: React.ReactNode;
  onClear: () => void;
}

/** The search field's width, shared with `SkeletonToolbar`. */
export const TOOLBAR_SEARCH = "min-w-0 flex-1 @3xl:w-[clamp(20rem,32cqw,25rem)] @3xl:flex-none";

/**
 * The one control row above a list (docs/ui-standard.md §3):
 * `[search 320–400] [Filter n] [applied chips…] … [representation] [actions]`.
 * While rows are selected, the selection bar takes its place at the same height.
 */
export function ListToolbar({
  search,
  filters,
  actions,
  actionsBeforeFilters = false,
  feedback,
  scope,
  scopeSelector,
  selection,
  scrollFilterChips = false,
}: {
  /** Another representation of the same rows (Table | Calendar); sits at the trailing end. */
  scope?: React.ReactNode;
  /** A compact scope parameter for the rows (e.g. a wave); sits beside the search. */
  scopeSelector?: React.ReactNode;
  search: SearchFieldProps;
  filters?: readonly FilterDefinition[];
  actions?: React.ReactNode;
  /** Puts the actions right after the search field, e.g. the button that submits it. */
  actionsBeforeFilters?: boolean;
  feedback?: React.ReactNode;
  selection?: ListSelection;
  scrollFilterChips?: boolean;
}) {
  const { t } = useLocale();
  const trailing = (scope || (actions && !actionsBeforeFilters)) && (
    <div className="ml-auto flex min-w-0 max-w-full items-center gap-2">
      {scope}
      {!actionsBeforeFilters && actions}
    </div>
  );
  return (
    <div data-slot="list-toolbar" className="@container flex flex-col gap-3">
      {selection && selection.count > 0 ? (
        <PageToolbar
          label={t("pageDataControls")}
          data-selection-bar=""
          className="min-h-control gap-2"
        >
          <span role="status" className="type-label tabular-nums">
            {t("selectedCount", { count: selection.count })}
          </span>
          {selection.actions}
          <Button type="button" variant="ghost" className="ml-auto" onClick={selection.onClear}>
            {t("clearSelection")}
          </Button>
        </PageToolbar>
      ) : (
        <PageToolbar label={t("pageDataControls")} className="gap-2">
          <SearchField {...search} className={cn(TOOLBAR_SEARCH, search.className)} />
          {scopeSelector}
          {actionsBeforeFilters && actions}
          {filters && filters.length > 0 && (
            <FilterMenu
              filters={filters}
              className={cn("min-w-0", scrollFilterChips && "flex-1")}
              scrollChips={scrollFilterChips}
            />
          )}
          {trailing}
        </PageToolbar>
      )}
      {feedback}
    </div>
  );
}
