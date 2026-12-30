"use client";

import { useEffect, useRef } from "react";
import { type FilterDefinition, FilterMenu } from "@/components/common/filter-menu";
import { SearchField, type SearchFieldProps } from "@/components/common/search-field";
import { ToolbarSortSlot } from "@/components/common/toolbar-sort-slot";
import { Button } from "@/components/ui/button";
import { focusListSearch, inOverlay, recoverLostFocus } from "@/lib/focus-recovery";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface ListSelection {
  count: number;
  actions: React.ReactNode;
  onClear: () => void;
}

export const TOOLBAR_SEARCH =
  "min-w-[min(100%,12rem)] flex-1 sm:min-w-48 @3xl:w-[clamp(20rem,32cqw,25rem)] @3xl:flex-none";

const CONTROLS_ROW = "min-w-0 flex flex-wrap items-center gap-2";

/** H55: the bar leaves when nothing is selected; a focus it held passes to the search. */
export function useSelectionBarFocus(
  rootRef: React.RefObject<HTMLElement | null>,
  selecting: boolean,
) {
  const held = useRef(false);
  useEffect(() => {
    const track = (event: FocusEvent) => {
      if (inOverlay(event.target)) return;
      held.current =
        event.target instanceof Element &&
        rootRef.current?.querySelector("[data-selection-bar]")?.contains(event.target) === true;
    };
    document.addEventListener("focusin", track);
    return () => document.removeEventListener("focusin", track);
  }, [rootRef]);
  useEffect(() => {
    if (selecting || !held.current) return;
    held.current = false;
    return recoverLostFocus(() => focusListSearch(rootRef.current));
  }, [selecting, rootRef]);
}

/** Announces the selection. It stays mounted, so the first row picked is announced too. */
export function SelectionStatus({ count }: { count: number }) {
  const { t } = useLocale();
  return (
    <span role="status" className="sr-only">
      {count > 0 && t("selectedCount", { count })}
    </span>
  );
}

/** Takes the place of the controls above a list while rows are selected. */
export function SelectionBar({ count, actions, onClear }: ListSelection) {
  const { t } = useLocale();
  return (
    <fieldset
      aria-label={t("pageDataControls")}
      data-selection-bar=""
      className={cn(CONTROLS_ROW, "min-h-control")}
    >
      <span aria-hidden="true" className="type-label tabular-nums">
        {t("selectedCount", { count })}
      </span>
      {actions}
      <Button type="button" variant="ghost" className="ml-auto" onClick={onClear}>
        {t("clearSelection")}
      </Button>
    </fieldset>
  );
}

/** docs/design/ui-standard.md §3: the selection bar replaces it at the same height. */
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
  const root = useRef<HTMLDivElement>(null);
  const selecting = Boolean(selection && selection.count > 0);
  useSelectionBarFocus(root, selecting);
  const trailing = (scope || actions) && (
    <div className="ml-auto flex min-w-0 max-w-full items-center gap-2">
      {scope}
      {actions}
    </div>
  );
  return (
    <div ref={root} data-slot="list-toolbar" className="@container relative flex flex-col gap-3">
      {selection && <SelectionStatus count={selection.count} />}
      {selection && selection.count > 0 ? (
        <SelectionBar {...selection} />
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
