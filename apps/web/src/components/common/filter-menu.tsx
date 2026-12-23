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
import { Dot } from "@/components/common/dot";
import { FilterChip } from "@/components/common/filter-chip";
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
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { useEdgeFade } from "@/hooks/use-edge-fade";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import type { Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

export interface FilterOption {
  value: string;
  label: string;
  color?: string;
  tone?: Tone;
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

/** docs/ui-standard.md §3 */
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

  // Multiple-choice stays in one menu so selecting chips cannot move a hover submenu from under the
  // pointer.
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
              label={
                active.length > 0 ? `${t("filtersLabel")}: ${active.length}` : t("filtersLabel")
              }
              variant="outline"
              className="relative shrink-0"
            >
              <FunnelIcon aria-hidden="true" />
              {active.length > 0 && (
                <CountChip
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 h-4 min-w-4 border-0 bg-primary px-1 font-normal text-primary-foreground"
                >
                  {active.length}
                </CountChip>
              )}
            </IconButton>
          ) : (
            <Button ref={triggerRef} variant="outline" type="button" className="shrink-0">
              <FunnelIcon aria-hidden="true" />
              {t("filtersLabel")}
            </Button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          ref={contentRef}
          align="start"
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
                      <span className="max-w-28 truncate type-meta">{summary}</span>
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
                    <DropdownMenuSubContent className="max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto">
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
        <FilterChips
          className={
            isMobile
              ? "edge-fade order-last flex basis-full items-center gap-2 overflow-x-auto overscroll-x-contain"
              : scrollChips
                ? "edge-fade flex min-w-0 items-center gap-2 overflow-x-auto overscroll-x-contain"
                : "contents"
          }
        >
          {active.map((filter) => (
            <FilterChip
              key={filter.id}
              className={cn((isMobile || scrollChips) && "max-w-none shrink-0")}
              label={filter.label}
              values={activeValues(filter).map(
                (value) => filter.options.find((option) => option.value === value)?.label ?? value,
              )}
              onEdit={() => {
                setMobileFilterId(filter.id);
                setOpen(true);
              }}
              onRemove={() => {
                clearFilter(filter);
                triggerRef.current?.focus();
              }}
            />
          ))}
        </FilterChips>
      )}
    </div>
  );
}

function FilterChips(props: React.ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useEdgeFade(ref);
  return <div ref={ref} {...props} />;
}

function OptionContent({ option }: { option: FilterOption }) {
  const { t } = useLocale();
  return (
    <>
      {option.tone ? (
        <Dot tone={option.tone} />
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
        <>
          <span aria-hidden="true" className="ml-2 type-meta tabular-nums">
            {option.count}
          </span>
          <span className="sr-only">, {t("tableResultCount", { count: option.count })}</span>
        </>
      )}
    </>
  );
}

const SEARCH_THRESHOLD = 7;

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
            // Menu typeahead must not steal typing; arrows and Escape still reach the menu.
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
          {t("clearSelection")}
        </DropdownMenuItem>
      )}
      {options.map((option) => {
        const checked = filter.value.includes(option.value);
        return (
          <DropdownMenuCheckboxItem
            key={option.value}
            checked={checked}
            // Multi-select shows every box so unselected rows don't look like plain text.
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
