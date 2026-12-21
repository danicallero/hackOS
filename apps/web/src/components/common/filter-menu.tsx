"use client";

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { FunnelIcon } from "@phosphor-icons/react/dist/csr/Funnel";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useEffect, useRef, useState } from "react";
import { CountChip } from "@/components/common/count-chip";
import { IconButton } from "@/components/common/icon-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { TONE_DOT, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

export interface FilterOption {
  value: string;
  label: string;
  /** Optional semantic CSS color for categorical identity. */
  color?: string;
  /** Status tone, rendered with the same dot the list uses for that state. */
  tone?: Tone;
  /** How many records this option would match; shown at the trailing edge. */
  count?: number;
}

export type FilterDefinition = {
  id: string;
  label: string;
  icon: PhosphorIcon;
  options: readonly FilterOption[];
} & (
  | {
      type: "single";
      value: string;
      resetValue: string;
      onChange: (value: string) => void;
    }
  | {
      type: "multiple";
      value: readonly string[];
      onChange: (value: string[]) => void;
    }
);

function activeValues(filter: FilterDefinition): readonly string[] {
  return filter.type === "multiple"
    ? filter.value
    : filter.value === filter.resetValue
      ? []
      : [filter.value];
}

function clearFilter(filter: FilterDefinition) {
  if (filter.type === "multiple") filter.onChange([]);
  else filter.onChange(filter.resetValue);
}

/** One categorical filter menu; controlled values stay owned by each list. */
/**
 * docs/ui-standard.md §3: a labelled "Filter" button with the applied count,
 * and the applied values as removable chips on the same row.
 */
export function FilterMenu({
  filters,
  className,
  scrollChips = false,
}: {
  filters: readonly FilterDefinition[];
  className?: string;
  scrollChips?: boolean;
}) {
  const { t } = useLocale();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [mobileFilterId, setMobileFilterId] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const mobileFilter = filters.find((filter) => filter.id === mobileFilterId);
  const active = filters.filter((filter) => activeValues(filter).length > 0);
  const activeCount = active.reduce((total, filter) => total + activeValues(filter).length, 0);

  // A multiple-choice category stays in one menu on every viewport, so
  // selecting chips cannot move a hover submenu out from under the pointer.
  useEffect(() => {
    if (!open || (!isMobile && !mobileFilterId)) return;
    const selector = mobileFilterId ? "[data-filter-menu-back]" : '[role^="menuitem"]';
    // Long lists open ready to type; touch screens keep the keyboard closed.
    const search =
      !isMobile && contentRef.current?.querySelector<HTMLElement>("[data-filter-search]");
    (search || contentRef.current?.querySelector<HTMLElement>(selector))?.focus();
  }, [open, isMobile, mobileFilterId]);

  function resetAll() {
    for (const filter of active) clearFilter(filter);
  }

  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2",
        !scrollChips && "flex-wrap",
        // On a phone the trigger sits beside the search and the chips take their own row below.
        isMobile && "contents",
        className,
      )}
    >
      <DropdownMenu
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setMobileFilterId(null);
        }}
      >
        <DropdownMenuTrigger asChild>
          {isMobile ? (
            <IconButton
              ref={triggerRef}
              label={activeCount > 0 ? `${t("filtersLabel")}: ${activeCount}` : t("filtersLabel")}
              variant="outline"
              className="relative shrink-0"
            >
              <FunnelIcon aria-hidden="true" />
              {activeCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-xs leading-none text-primary-foreground tabular-nums"
                >
                  {activeCount}
                </span>
              )}
            </IconButton>
          ) : (
            <Button ref={triggerRef} variant="outline" type="button" className="shrink-0">
              <FunnelIcon aria-hidden="true" />
              {t("filtersLabel")}
              {activeCount > 0 && <CountChip>{activeCount}</CountChip>}
            </Button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          ref={contentRef}
          align="start"
          collisionPadding={8}
          className="w-64 max-w-[calc(100vw-2rem)]"
        >
          {mobileFilter ? (
            <>
              <DropdownMenuItem
                data-filter-menu-back
                onSelect={(event) => {
                  event.preventDefault();
                  setMobileFilterId(null);
                }}
              >
                <ArrowLeftIcon aria-hidden="true" />
                {t("back")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{mobileFilter.label}</DropdownMenuLabel>
              <FilterOptions filter={mobileFilter} />
            </>
          ) : (
            <>
              {filters.map((filter) => {
                const Icon = filter.icon;
                const values = activeValues(filter);
                const summary =
                  filter.type === "single"
                    ? (filter.options.find((option) => option.value === filter.value)?.label ??
                      filter.value)
                    : values.length === 1
                      ? (filter.options.find((option) => option.value === values[0])?.label ??
                        values[0])
                      : String(values.length);
                const label = (
                  <>
                    <Icon aria-hidden="true" />
                    <span className="flex-1">{filter.label}</span>
                    {values.length > 0 && (
                      <span className="text-muted-foreground max-w-28 truncate text-xs">
                        {summary}
                      </span>
                    )}
                  </>
                );
                return isMobile || filter.type === "multiple" ? (
                  <DropdownMenuItem
                    key={filter.id}
                    onSelect={(event) => {
                      event.preventDefault();
                      setMobileFilterId(filter.id);
                    }}
                  >
                    {label}
                    <CaretRightIcon aria-hidden="true" className="size-3.5" />
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuSub key={filter.id}>
                    <DropdownMenuSubTrigger>{label}</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent
                      collisionPadding={8}
                      className="max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto"
                    >
                      <DropdownMenuLabel>{filter.label}</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <FilterOptions filter={filter} />
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                );
              })}
              {active.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={resetAll}>
                    <XIcon aria-hidden="true" />
                    {t("clearFilters")}
                  </DropdownMenuItem>
                </>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {active.length > 0 && (
        <div
          className={
            scrollChips
              ? "flex min-w-0 items-center gap-2 overflow-x-auto overscroll-x-contain"
              : isMobile
                ? "order-last flex basis-full flex-wrap items-center gap-2"
                : "contents"
          }
        >
          {active.flatMap((filter) =>
            activeValues(filter).map((value) => {
              const label = filter.options.find((option) => option.value === value)?.label ?? value;
              return (
                <Button
                  key={`${filter.id}:${value}`}
                  type="button"
                  variant="secondary"
                  size="xs"
                  className={cn("max-w-full font-normal", scrollChips && "shrink-0")}
                  onClick={() => {
                    if (filter.type === "multiple") {
                      filter.onChange(filter.value.filter((selected) => selected !== value));
                    } else clearFilter(filter);
                    triggerRef.current?.focus();
                  }}
                >
                  <span className="sr-only">
                    {t("removeItemLabel", { name: `${filter.label}: ${label}` })}
                  </span>
                  <span aria-hidden="true" className="truncate">
                    {filter.label}: {label}
                  </span>
                  <XIcon aria-hidden="true" className="size-3.5 shrink-0" />
                </Button>
              );
            }),
          )}
        </div>
      )}
    </div>
  );
}

function OptionContent({ option }: { option: FilterOption }) {
  return (
    <>
      {option.tone ? (
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", TONE_DOT[option.tone])}
        />
      ) : (
        option.color && (
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: option.color }}
          />
        )
      )}
      <span className="flex-1 wrap-break-word">{option.label}</span>
      {option.count !== undefined && (
        <span aria-hidden="true" className="text-muted-foreground ml-2 text-xs tabular-nums">
          {option.count}
        </span>
      )}
    </>
  );
}

const SEARCH_THRESHOLD = 7;

/** Best matches first: names that start with the query, then those containing it. */
function matchOptions(options: readonly FilterOption[], query: string): FilterOption[] {
  const needle = normalizeSearchText(query);
  if (!needle) return [...options];
  const scored = options.flatMap((option) => {
    const text = normalizeSearchText(option.label);
    const index = text.indexOf(needle);
    if (index === -1) return [];
    const wordStart = index === 0 || text[index - 1] === " ";
    return [{ option, rank: index === 0 ? 0 : wordStart ? 1 : 2 }];
  });
  return scored.sort((a, b) => a.rank - b.rank).map((entry) => entry.option);
}

function FilterOptions({ filter }: { filter: FilterDefinition }) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const searchable = filter.options.length > SEARCH_THRESHOLD;
  const options = searchable ? matchOptions(filter.options, query) : filter.options;

  function toggle(option: FilterOption) {
    if (filter.type === "single") filter.onChange(option.value);
    else {
      filter.onChange(
        filter.value.includes(option.value)
          ? filter.value.filter((value) => value !== option.value)
          : [...filter.value, option.value],
      );
    }
  }

  const search = searchable && (
    <div className="bg-popover sticky top-0 z-raised -mx-1 -mt-1 mb-1 border-b p-2">
      <div className="relative">
        <MagnifyingGlassIcon
          aria-hidden="true"
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2"
        />
        <Input
          data-filter-search
          type="search"
          value={query}
          placeholder={t("search")}
          aria-label={`${t("search")}: ${filter.label}`}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            // Menu typeahead and shortcuts must not steal what is typed here;
            // arrows still move into the list and Escape still closes the menu.
            if (event.key === "Enter") {
              event.preventDefault();
              event.stopPropagation();
              if (options[0]) toggle(options[0]);
            } else if (
              event.key !== "ArrowDown" &&
              event.key !== "ArrowUp" &&
              event.key !== "Escape"
            ) {
              event.stopPropagation();
            }
          }}
          className="pr-2 pl-8 text-sm [&::-webkit-search-cancel-button]:appearance-none"
        />
      </div>
    </div>
  );

  if (filter.type === "single") {
    return (
      <>
        {search}
        <DropdownMenuRadioGroup value={filter.value} onValueChange={filter.onChange}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              <OptionContent option={option} />
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {searchable && options.length === 0 && <NoMatches />}
      </>
    );
  }
  return (
    <>
      {search}
      {filter.value.length > 0 && (
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            filter.onChange([]);
          }}
        >
          <XIcon aria-hidden="true" />
          {t("clear")}
        </DropdownMenuItem>
      )}
      {options.map((option) => {
        const checked = filter.value.includes(option.value);
        return (
          <DropdownMenuCheckboxItem
            key={option.value}
            checked={checked}
            // Multi-select reads as a checklist: every option shows its box, not
            // only the selected ones, so unselected rows don't look like plain text.
            className="pl-2 [&>span:first-child]:hidden"
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={() => toggle(option)}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex size-4 shrink-0 items-center justify-center rounded-mark border",
                checked ? "border-primary bg-primary text-primary-foreground" : "border-input",
              )}
            >
              {checked && <CheckIcon weight="bold" className="size-3" />}
            </span>
            <OptionContent option={option} />
          </DropdownMenuCheckboxItem>
        );
      })}
      {searchable && options.length === 0 && <NoMatches />}
    </>
  );
}

function NoMatches() {
  const { t } = useLocale();
  return <p className="text-muted-foreground px-2 py-3 text-center text-sm">{t("noMatches")}</p>;
}
