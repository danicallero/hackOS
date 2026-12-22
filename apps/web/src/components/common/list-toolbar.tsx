"use client";

import { type FilterDefinition, FilterMenu } from "@/components/common/filter-menu";
import { SearchField, type SearchFieldProps } from "@/components/common/search-field";
import { ToolbarSortSlot } from "@/components/common/toolbar-sort-slot";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface ListSelection {
  count: number;
  actions: React.ReactNode;
  onClear: () => void;
}

export const TOOLBAR_SEARCH =
  "min-w-[min(100%,9rem)] flex-1 sm:min-w-48 @3xl:w-[clamp(20rem,32cqw,25rem)] @3xl:flex-none";

const CONTROLS_ROW = "min-w-0 flex flex-wrap items-center gap-2";

/** docs/ui-standard.md §3: the selection bar replaces it at the same height. */
export function ListToolbar({
  search,
  filters,
  actions,
  feedback,
  scope,
  scopeSelector,
  selection,
  scrollFilterChips = false,
}: {
  scope?: React.ReactNode;
  scopeSelector?: React.ReactNode;
  search: SearchFieldProps;
  filters?: readonly FilterDefinition[];
  actions?: React.ReactNode;
  feedback?: React.ReactNode;
  selection?: ListSelection;
  scrollFilterChips?: boolean;
}) {
  const { t } = useLocale();
  const trailing = (scope || actions) && (
    <div className="ml-auto flex min-w-0 max-w-full items-center gap-2">
      {scope}
      {actions}
    </div>
  );
  return (
    <div data-slot="list-toolbar" className="@container flex flex-col gap-3">
      {selection && selection.count > 0 ? (
        <fieldset
          aria-label={t("pageDataControls")}
          data-selection-bar=""
          className={cn(CONTROLS_ROW, "min-h-control")}
        >
          <span role="status" className="type-label tabular-nums">
            {t("selectedCount", { count: selection.count })}
          </span>
          {selection.actions}
          <Button type="button" variant="ghost" className="ml-auto" onClick={selection.onClear}>
            {t("clearSelection")}
          </Button>
        </fieldset>
      ) : (
        <fieldset aria-label={t("pageDataControls")} className={CONTROLS_ROW}>
          <SearchField {...search} className={cn(TOOLBAR_SEARCH, search.className)} />
          {scopeSelector}
          {filters && filters.length > 0 && (
            <FilterMenu
              filters={filters}
              className={cn("min-w-0", scrollFilterChips && "flex-1")}
              scrollChips={scrollFilterChips}
            />
          )}
          <ToolbarSortSlot />
          {trailing}
        </fieldset>
      )}
      {feedback}
    </div>
  );
}
