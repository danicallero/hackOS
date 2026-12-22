"use client";

import { ArrowDownIcon } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowsDownUpIcon } from "@phosphor-icons/react/dist/csr/ArrowsDownUp";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/csr/ArrowUp";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import {
  editableTableCellProps,
  editableTableControlProps,
} from "@/components/common/editable-table-grid";
import type { EmptyArtKind } from "@/components/common/empty-art";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PlainButton } from "@/components/common/plain-button";
import { type RowAction, RowActions, tableRowActionSlots } from "@/components/common/row-actions";
import { SkeletonCell, SkeletonInline, SkeletonRows } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useScrollRestoration } from "@/hooks/use-scroll-restoration";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const DEFAULT_SORT = "__default";

export interface SortKey {
  id: string;
  dir: "asc" | "desc";
}

/** H55: narrow lists have no column headers to click. */
export function SortMenu<T>({
  columns,
  sort,
  onSortChange,
}: {
  columns: readonly Column<T>[];
  sort: readonly SortKey[];
  onSortChange: (sort: SortKey[]) => void;
}) {
  const { t } = useLocale();
  const current = sort[0] ?? null;
  const sortable = columns.filter((col) => col.sortValue || col.sortable);
  if (sortable.length === 0) return null;
  return (
    <>
      <Select
        value={current?.id ?? DEFAULT_SORT}
        onValueChange={(id) =>
          onSortChange(id === DEFAULT_SORT ? [] : [{ id, dir: current?.dir ?? "asc" }])
        }
      >
        <SelectTrigger
          aria-label={t("sortOrder")}
          className="w-(--control-height-default) shrink-0 justify-center p-0 [&>svg:last-child]:hidden"
        >
          <ArrowsDownUpIcon aria-hidden="true" className="text-foreground" />
        </SelectTrigger>
        <SelectContent align="end">
          <SelectItem value={DEFAULT_SORT}>{t("defaultOrder")}</SelectItem>
          {sortable.map((col) => (
            <SelectItem key={col.id} value={col.id}>
              {col.sortLabel ?? (typeof col.header === "string" ? col.header : col.id)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {current && (
        <IconButton
          variant="outline"
          label={t(current.dir === "asc" ? "sortAscending" : "sortDescending")}
          onClick={() =>
            onSortChange([
              { id: current.id, dir: current.dir === "asc" ? "desc" : "asc" },
              ...sort.slice(1),
            ])
          }
        >
          {current.dir === "asc" ? (
            <ArrowUpIcon aria-hidden="true" />
          ) : (
            <ArrowDownIcon aria-hidden="true" />
          )}
        </IconButton>
      )}
    </>
  );
}

export function nextSort(sort: readonly SortKey[], id: string, additive: boolean): SortKey[] {
  const existing = sort.find((key) => key.id === id);
  if (!additive) {
    if (sort.length !== 1 || !existing) return [{ id, dir: "asc" }];
    return existing.dir === "asc" ? [{ id, dir: "desc" }] : [];
  }
  if (!existing) return [...sort, { id, dir: "asc" }];
  return existing.dir === "asc"
    ? sort.map((key) => (key.id === id ? { id, dir: "desc" } : key))
    : sort.filter((key) => key.id !== id);
}

/** Ties on every key keep their incoming order. */
export function sortRows<T>(
  rows: readonly T[],
  sort: readonly SortKey[],
  columns: readonly Pick<Column<T>, "id" | "sortValue">[],
): T[] {
  const keys = sort.flatMap((key) => {
    const value = columns.find((col) => col.id === key.id)?.sortValue;
    return value ? [{ value, dir: key.dir === "asc" ? 1 : -1 }] : [];
  });
  if (keys.length === 0) return [...rows];
  return [...rows].sort((a, b) => {
    for (const { value, dir } of keys) {
      const av = value(a) ?? "";
      const bv = value(b) ?? "";
      if (av < bv) return -dir;
      if (av > bv) return dir;
    }
    return 0;
  });
}

export interface Column<T> {
  id: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number;
  /** For server-ordered columns (see `sort`). */
  sortable?: boolean;
  /** Totals cell, computed over all of `data`. Not shown by `renderMobileRow`. */
  footer?: React.ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
  headerClassName?: string;
  /**
   * e.g. "w-40". Any width switches the table to fixed layout so widths stay put across pages and
   * sorts.
   */
  width?: string;
  /** An inline editor owns its focus and overflow; needs `grid`. */
  editable?: boolean;
  /** For a header that is not plain text. */
  sortLabel?: string;
  /**
   * A static attribute of the record and the value `hideConstantColumns` compares. Never set it on
   * a status or live figure: those stay visible even when every row shares them.
   */
  attribute?: (row: T) => unknown;
}

/** docs/ui-standard.md §3: a value shared by every row says nothing about any one record. */
export function constantColumnIds<T>(
  columns: readonly Pick<Column<T>, "id" | "attribute">[],
  data: readonly T[],
): Set<string> {
  const hidden = new Set<string>();
  if (data.length < 2) return hidden;
  for (const col of columns.slice(1)) {
    const read = col.attribute;
    if (!read) continue;
    const first = JSON.stringify(read(data[0]) ?? null);
    if (data.every((row) => JSON.stringify(read(row) ?? null) === first)) hidden.add(col.id);
  }
  return hidden;
}

/** docs/ui-standard.md §3: blank cells are blank, never a dash. */
function isBlank(node: React.ReactNode): boolean {
  if (node === null || node === undefined || node === false || node === "") return true;
  return Array.isArray(node) && node.every(isBlank);
}

/**
 * docs/ui-standard.md §3. A column's `attribute` is its value when it has one, since a cell may
 * wrap a blank value.
 */
export function emptyColumnIds<T>(
  columns: readonly Pick<Column<T>, "id" | "cell" | "footer" | "editable" | "attribute">[],
  data: readonly T[],
): Set<string> {
  const hidden = new Set<string>();
  if (data.length === 0) return hidden;
  for (const col of columns.slice(1)) {
    if (col.footer !== undefined || col.editable) continue;
    const read = col.attribute ?? col.cell;
    if (data.every((row) => isBlank(read(row) as React.ReactNode))) hidden.add(col.id);
  }
  return hidden;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  /** Rendered even when the list is empty. */
  appendRow?: React.ReactNode;
  /**
   * Editable table with spreadsheet keyboard navigation. The value is the data-attribute prefix
   * given to the inline editors as their `grid`.
   */
  grid?: string;
  data: T[];
  getRowId: (row: T) => string;
  rowActions?: (row: T) => RowAction[];
  /** Tells each row's "⋯" apart for assistive tech and voice control. */
  rowName?: (row: T) => string;
  /** For what is not a context action (drag handle, a primary claim button). */
  rowControl?: {
    /** Must fit the widest control. */
    width: string;
    cell: (row: T) => React.ReactNode;
  };
  onRowClick?: (row: T) => void;
  /** A null row falls back to `onRowClick`, or stays inert without one. */
  getRowHref?: (row: T) => string | null;
  /** docs/ui-standard.md §3 */
  hideConstantColumns?: boolean;
  renderMobileRow?: (row: T) => React.ReactNode;
  pageSize?: number;
  pageSizeOptions?: readonly number[];
  loading?: boolean;
  /** Makes placeholder rows as tall as `ROW_META` rows, so nothing jumps on load. */
  skeletonMeta?: boolean;
  /** What is missing, in the list's own words: there is no generic "nothing to show". */
  empty: {
    title: string;
    description?: string;
    action?: React.ReactNode;
    art?: EmptyArtKind;
  };
  filteredEmpty?: {
    active: boolean;
    onClear: () => void;
    title?: string;
  };
  error?: { message: string; onRetry?: () => void };
  /** Keeps the current rows available. */
  mutationError?: { message: string; onRetry?: () => void };
  className?: string;
  /** e.g. a min width so a fixed layout scrolls instead of squeezing flexible columns. */
  tableClassName?: string;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (ids: Set<string>) => void;
  selectionMenu?: React.ReactNode;
  /** Set when the page shows `SortMenu` in its toolbar. */
  externalMobileSort?: boolean;
  /**
   * Persists search, sort, page and scroll across a trip to a detail page and back. Unique per
   * table instance on the page.
   */
  stateKey?: string;
  /** Server-ordered rows: header clicks are reported instead of reordering `data`. */
  sort?: readonly SortKey[];
  onSortChange?: (sort: SortKey[]) => void;
  /**
   * Search and sort applied but not paginated, so a caller can page through rows in the on-screen
   * order.
   */
  onVisibleRowsChange?: (rows: T[]) => void;
  /** Must render a `DataTableRow` with `key={getRowId(row)}`. */
  renderRow?: (
    row: T,
    props: { className?: string; onClick?: (event: React.MouseEvent) => void },
    cells: React.ReactNode,
  ) => React.ReactNode;
}

const FLEXIBLE_COLUMN_MIN_REM = 14;
const PERCENT_COLUMN_MIN_REM = 9;

/**
 * A fixed layout gives unsized columns only the leftover width, which can reach zero and let
 * content run under the next column.
 */
function fixedLayoutMinWidth(
  columns: readonly { width?: string }[],
  fixedRem: number,
): string | undefined {
  if (!columns.some((col) => col.width)) return undefined;
  let rem = fixedRem;
  for (const col of columns) {
    const spacing = col.width?.match(/(?:^|\s)w-(\d+(?:\.\d+)?)(?:\s|$)/);
    // A percentage column scales with the table; counting it as unsized forces needless scrolling.
    const percent = /(?:^|\s)w-\[\d+%\](?:\s|$)/.test(col.width ?? "");
    rem += spacing
      ? Number(spacing[1]) / 4
      : percent
        ? PERCENT_COLUMN_MIN_REM
        : FLEXIBLE_COLUMN_MIN_REM;
  }
  return `${rem}rem`;
}

/**
 * Fixed-layout columns do not grow to fit their buttons, so the width follows the most slots any
 * row uses.
 */
const ACTIONS_WIDTH = [
  { className: "w-12", rem: 3 },
  { className: "w-12", rem: 3 },
  { className: "w-20", rem: 5 },
  { className: "w-28", rem: 7 },
] as const;
/** Fits the longest translated label of a `showLabel` action. */
const LABELLED_ACTION_WIDTH = { className: "w-48", rem: 12 } as const;

export const TOTALS_ROW = "border-t-2 border-t-foreground bg-muted font-normal";

const alignClass = { left: "text-left", right: "text-right", center: "text-center" } as const;

/** docs/ui-standard.md §2: a cell marks its meta line with `ROW_META` to get the taller row. */
export const DataTableRow = TableRow;

export const ROW_CELL = "h-10 py-1 has-[[data-row-meta]]:h-14";

export const ROW_META = {
  "data-row-meta": "",
  className: "text-muted-foreground block truncate text-meta",
} as const;
const ROW_LINK =
  "block w-full min-w-0 rounded-control text-left outline-none focus-visible:ring-2 focus-visible:ring-ring";
const SKELETON_ROWS = 8;
const INTERACTIVE =
  "a,button,input,select,textarea,label,[role=checkbox],[role=menuitem],[role=switch]";

function opensRow(event: React.MouseEvent) {
  const target = event.target as Element | null;
  if (target?.closest(INTERACTIVE)) return false;
  return !window.getSelection()?.toString();
}

/** Without room, text after a right-aligned column reads as part of the number. */
function followsNumbers<T>(columns: Column<T>[], index: number) {
  return columns[index - 1]?.align === "right" && columns[index]?.align !== "right";
}

function visibleText(element: Element): string {
  return Array.from(element.childNodes, (node) => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (!(node instanceof Element) || node.classList.contains("sr-only")) return "";
    const text = visibleText(node);
    return window.getComputedStyle(node).display === "inline" ? text : ` ${text} `;
  }).join("");
}

function DataTableCell({ children, className }: { children: React.ReactNode; className?: string }) {
  const descriptionId = useId();
  const cellRef = useRef<HTMLTableCellElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [open, setOpen] = useState(false);
  const [fullValue, setFullValue] = useState("");

  useLayoutEffect(() => {
    const cell = cellRef.current;
    if (!cell) return;
    const measure = () => {
      const hasOverflow = (element: HTMLElement) =>
        element.scrollWidth > element.clientWidth + 1 ||
        element.scrollHeight > element.clientHeight + 1;
      const truncated =
        hasOverflow(cell) ||
        Array.from(cell.querySelectorAll<HTMLElement>("*")).some(
          (element) =>
            !element.closest(".sr-only") &&
            Boolean(visibleText(element).trim()) &&
            hasOverflow(element),
        );
      setOverflowing(truncated);
      if (truncated) {
        setFullValue(visibleText(cell).replace(/\s+/g, " ").trim());
      }
    };
    measure();
    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    const observeContent = () => {
      resizeObserver?.observe(cell);
      for (const element of cell.querySelectorAll<HTMLElement>("*")) {
        resizeObserver?.observe(element);
      }
    };
    observeContent();
    const mutationObserver = new MutationObserver(() => {
      observeContent();
      measure();
    });
    mutationObserver.observe(cell, {
      attributes: true,
      attributeFilter: ["style", "class"],
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => {
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
    };
  }, []);

  const cell = (
    <TableCell
      ref={cellRef}
      tabIndex={overflowing ? 0 : undefined}
      title={overflowing ? fullValue : undefined}
      aria-describedby={overflowing ? descriptionId : undefined}
      className={cn(
        className,
        overflowing && "focus-visible:inset-ring-2 focus-visible:inset-ring-ring",
      )}
      onFocus={overflowing ? () => setOpen(true) : undefined}
      onClick={
        overflowing
          ? (event) => {
              event.stopPropagation();
              setOpen(true);
            }
          : undefined
      }
      onBlur={
        overflowing
          ? (event) => {
              const content = document.querySelector('[data-slot="popover-content"]');
              if (!content?.contains(event.relatedTarget as Node | null)) setOpen(false);
            }
          : undefined
      }
    >
      {children}
    </TableCell>
  );

  // The wrapper is unconditional: adding it only once a cell overflows would
  // remount the <td>, leaving the observers on a detached node that then reports
  // no overflow and takes the full value away again.
  return (
    <Popover open={overflowing && open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>{cell}</PopoverAnchor>
      {overflowing && (
        <PopoverContent
          id={descriptionId}
          role="tooltip"
          align="start"
          className="max-h-60 max-w-[min(24rem,calc(100vw-2rem))] overflow-auto whitespace-normal break-words p-3 text-sm"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          {fullValue}
        </PopoverContent>
      )}
    </Popover>
  );
}

/** Matches Tailwind's `@3xl`. */
const TABLE_MIN_WIDTH = 768;

/**
 * `null` until measured, so server and first client render match; callers render both layouts,
 * CSS-switched, until then.
 */
function useTableLayout(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!enabled || !node || typeof ResizeObserver === "undefined") return;
    // clientWidth excludes the border, like the `@3xl` container query it replaces.
    const measure = () => setWide(node.clientWidth >= TABLE_MIN_WIDTH);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled]);
  return { ref, wide };
}

export function DataTable<T>({
  columns: allColumns,
  grid,
  data,
  getRowId,
  rowActions,
  rowName,
  rowControl,
  onRowClick,
  getRowHref,
  hideConstantColumns = false,
  renderMobileRow,
  pageSize: initialPageSize,
  pageSizeOptions,
  loading,
  skeletonMeta = false,
  empty,
  filteredEmpty,
  error,
  mutationError,
  className,
  tableClassName,
  selectable,
  selectedIds,
  onSelectionChange,
  selectionMenu,
  externalMobileSort = false,
  stateKey,
  sort: controlledSort,
  onSortChange,
  onVisibleRowsChange,
  renderRow,
  appendRow,
}: DataTableProps<T>) {
  const { t } = useLocale();
  const columns = useMemo(() => {
    const hidden = emptyColumnIds(allColumns, data);
    if (hideConstantColumns) for (const id of constantColumnIds(allColumns, data)) hidden.add(id);
    return hidden.size ? allColumns.filter((col) => !hidden.has(col.id)) : allColumns;
  }, [allColumns, data, hideConstantColumns]);
  const { ref: frameRef, wide } = useTableLayout(Boolean(renderMobileRow));
  const showTable = !renderMobileRow || wide !== false;
  // A custom row (sortable) registers its id on mount, so the two layouts must
  // never coexist: until measured, only the table is emitted.
  const showMobile = Boolean(renderMobileRow) && (renderRow ? wide === false : wide !== true);
  const [storedSort, setStoredSort] = usePersistedState<SortKey[]>(
    stateKey ? `${stateKey}:sorts` : null,
    [],
  );
  const [preferredPageSize, setPreferredPageSize] = usePersistedState(
    stateKey ? `${stateKey}:pageSize` : null,
    initialPageSize ?? 50,
  );
  const pageSize = pageSizeOptions?.includes(preferredPageSize)
    ? preferredPageSize
    : initialPageSize;
  const pageSizeId = useId();
  const [page, setPage] = usePersistedState(stateKey ? `${stateKey}:page` : null, 0);
  useScrollRestoration(stateKey ? `${stateKey}:scroll` : null, !loading);
  const serverSorted = controlledSort !== undefined;
  const setSort = (next: SortKey[]) => (serverSorted ? onSortChange?.(next) : setStoredSort(next));
  const sort = useMemo(
    () =>
      (serverSorted ? controlledSort : Array.isArray(storedSort) ? storedSort : []).filter((key) =>
        columns.some((col) => col.id === key.id && (col.sortValue || col.sortable)),
      ),
    [serverSorted, controlledSort, storedSort, columns],
  );

  const sorted = useMemo(
    () => (sort.length && !serverSorted ? sortRows(data, sort, columns) : data),
    [data, sort, serverSorted, columns],
  );

  const reportedRows = useRef<T[] | null>(null);
  // Inline column definitions can recompute the same sorted sequence after a
  // parent stores it (H13). Report only changed rows/order to avoid a render loop.
  useEffect(() => {
    const previous = reportedRows.current;
    if (
      previous &&
      previous.length === sorted.length &&
      previous.every((row, index) => row === sorted[index])
    )
      return;
    reportedRows.current = sorted;
    onVisibleRowsChange?.(sorted);
  }, [sorted, onVisibleRowsChange]);

  const pageCount = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const current = Math.min(page, pageCount - 1);
  const rows = pageSize ? sorted.slice(current * pageSize, current * pageSize + pageSize) : sorted;

  const sortableColumns = columns.filter((col) => col.sortValue || col.sortable);
  const mobileSort = sort[0] ?? null;
  const columnName = (col: Column<T>) =>
    col.sortLabel ?? (typeof col.header === "string" ? col.header : col.id);

  const toggleSort = (id: string, additive: boolean) => {
    setSort(nextSort(sort, id, additive));
    setPage(0);
  };

  const router = useRouter();
  const checkboxCol = selectable ? 1 : 0;
  const opensRecords = Boolean(onRowClick || getRowHref);
  const trailingCols = (rowActions ? 1 : 0) + (rowControl ? 1 : 0);
  const colCount = columns.length + checkboxCol + trailingCols;
  // Every row, not only the page, so paging never moves columns.
  const allRowActions = rowActions ? data.map(rowActions) : [];
  const actionsWidth = allRowActions.some((actions) => actions.some((a) => a.showLabel))
    ? LABELLED_ACTION_WIDTH
    : ACTIONS_WIDTH[Math.max(appendRow ? 2 : 0, ...allRowActions.map(tableRowActionSlots))];

  const allSelected =
    selectable && selectedIds && data.length > 0 && data.every((r) => selectedIds.has(getRowId(r)));

  const toggleAll = () => {
    if (!onSelectionChange || !selectedIds) return;
    if (allSelected) {
      onSelectionChange(new Set());
    } else {
      onSelectionChange(new Set(data.map((r) => getRowId(r))));
    }
  };

  const toggleOne = (id: string) => {
    if (!onSelectionChange || !selectedIds) return;
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onSelectionChange(next);
  };

  const selectedCount = selectedIds?.size ?? 0;
  const isEmpty = !error && !loading && rows.length === 0;

  function renderEmptyState() {
    if (error)
      return (
        <div role="alert">
          <EmptyState
            art="warning"
            title={error.message}
            action={
              error.onRetry && (
                <Button type="button" variant="outline" onClick={error.onRetry}>
                  {t("retry")}
                </Button>
              )
            }
          />
        </div>
      );
    return filteredEmpty?.active ? (
      <EmptyState
        art="search"
        title={filteredEmpty?.title ?? t("noFilteredResults")}
        action={
          <Button type="button" variant="outline" onClick={filteredEmpty.onClear}>
            {t("clearFilters")}
          </Button>
        }
      />
    ) : (
      <EmptyState
        art={empty.art ?? "list"}
        title={empty.title}
        description={empty.description}
        action={empty.action}
      />
    );
  }

  return (
    <div className={cn("min-w-0 space-y-4", renderMobileRow && "@container", className)}>
      {/* docs/ui-standard.md §3 */}
      <div ref={frameRef} data-enter="" className="@container flex flex-col overflow-hidden">
        {mutationError && (
          <ContextualError
            message={mutationError.message}
            onRetry={mutationError.onRetry}
            className="m-4"
          />
        )}
        {showTable && (
          <div className={cn("overflow-x-auto", renderMobileRow && "hidden @3xl:block")}>
            {error || (isEmpty && !appendRow) ? (
              <div className="min-w-0">{renderEmptyState()}</div>
            ) : (
              <Table
                className={cn(columns.some((col) => col.width) && "table-fixed", tableClassName)}
                style={
                  tableClassName?.includes("min-w-")
                    ? undefined
                    : {
                        minWidth: fixedLayoutMinWidth(
                          columns,
                          (selectable ? 4 : 0) +
                            (rowActions ? actionsWidth.rem : 0) +
                            (rowControl ? Number(rowControl.width.replace("w-", "")) / 4 : 0),
                        ),
                      }
                }
              >
                <TableHeader>
                  <TooltipProvider>
                    <TableRow className="hover:bg-transparent">
                      {selectable && (
                        <TableHead className={selectionMenu ? "w-16" : "w-10"}>
                          <div className="flex items-center gap-0.5">
                            <Checkbox
                              checked={allSelected}
                              onCheckedChange={toggleAll}
                              aria-label={t("selectAll")}
                            />
                            {selectionMenu}
                          </div>
                        </TableHead>
                      )}
                      {columns.map((col, index) => {
                        const level = sort.findIndex((key) => key.id === col.id);
                        const key = level >= 0 ? sort[level] : null;
                        const button = (
                          <PlainButton
                            type="button"
                            onClick={(event) => toggleSort(col.id, event.shiftKey)}
                            className={cn(
                              "group/sort button-interaction touch-target hover:text-foreground inline-flex min-h-(--target-min) select-none items-center gap-1 font-medium transition-colors",
                              // The arrow leads a right-aligned label, so the label ends where its
                              // numbers do.
                              col.align === "right" && "flex-row-reverse",
                            )}
                            aria-label={
                              key && sort.length > 1
                                ? t("sortByLevel", {
                                    column: columnName(col),
                                    level: level + 1,
                                    direction: t(
                                      key.dir === "asc" ? "sortAscending" : "sortDescending",
                                    ),
                                  })
                                : t("sortBy", { column: columnName(col) })
                            }
                          >
                            {col.header}
                            {key ? (
                              key.dir === "asc" ? (
                                <ArrowUpIcon aria-hidden="true" className="size-3.5" />
                              ) : (
                                <ArrowDownIcon aria-hidden="true" className="size-3.5" />
                              )
                            ) : (
                              // docs/ui-standard.md §3: only the active column shows its arrow; others hint on hover.
                              <ArrowsDownUpIcon
                                aria-hidden="true"
                                className="size-3.5 opacity-0 group-hover/sort:opacity-50 group-focus-visible/sort:opacity-50"
                              />
                            )}
                            {key && sort.length > 1 && (
                              <span aria-hidden="true" className="text-xs tabular-nums">
                                {level + 1}
                              </span>
                            )}
                          </PlainButton>
                        );
                        return (
                          <TableHead
                            key={col.id}
                            aria-sort={
                              level === 0 && key
                                ? key.dir === "asc"
                                  ? "ascending"
                                  : "descending"
                                : col.sortValue || col.sortable
                                  ? "none"
                                  : undefined
                            }
                            className={cn(
                              "text-muted-foreground text-meta",
                              alignClass[col.align ?? "left"],
                              col.width,
                              followsNumbers(columns, index) && "pl-6",
                              col.headerClassName,
                            )}
                          >
                            {col.sortValue || col.sortable ? (
                              <Tooltip>
                                <TooltipTrigger asChild>{button}</TooltipTrigger>
                                {sort.length > 0 && (
                                  <TooltipContent>{t("sortAddHint")}</TooltipContent>
                                )}
                              </Tooltip>
                            ) : (
                              col.header
                            )}
                          </TableHead>
                        );
                      })}
                      {rowActions && (
                        <TableHead className={actionsWidth.className}>
                          <span className="sr-only">{t("actionsColumn")}</span>
                        </TableHead>
                      )}
                      {rowControl && (
                        <TableHead className={rowControl.width}>
                          <span className="sr-only">{t("actionsColumn")}</span>
                        </TableHead>
                      )}
                    </TableRow>
                  </TooltipProvider>
                </TableHeader>
                <TableBody>
                  {loading
                    ? Array.from({ length: SKELETON_ROWS }, (_, i) => `skeleton-row-${i}`).map(
                        (rowKey) => (
                          <TableRow key={rowKey} className="hover:bg-transparent">
                            {Array.from({ length: colCount }, (_, j) => `${rowKey}-cell-${j}`).map(
                              (cellKey) => (
                                <TableCell key={cellKey} className={ROW_CELL}>
                                  <SkeletonCell meta={skeletonMeta} />
                                </TableCell>
                              ),
                            )}
                          </TableRow>
                        ),
                      )
                    : rows.map((row) => {
                        const rowId = getRowId(row);
                        const checked = selectable && selectedIds?.has(rowId);
                        const rowHref = getRowHref?.(row) ?? null;
                        const interactive =
                          opensRecords && (rowHref !== null || !getRowHref || Boolean(onRowClick));
                        const rowProps = {
                          className: cn("group/row", interactive && "cursor-pointer"),
                          onPointerEnter: rowHref ? () => router.prefetch(rowHref) : undefined,
                          onClick: interactive
                            ? (event: React.MouseEvent) => {
                                if (!opensRow(event)) return;
                                if (rowHref && (event.metaKey || event.ctrlKey)) {
                                  window.open(rowHref, "_blank", "noopener");
                                } else if (rowHref) router.push(rowHref);
                                else onRowClick?.(row);
                              }
                            : undefined,
                        };
                        // docs/ui-standard.md §3: a real link, so keyboard and assistive tech reach
                        // the record.
                        const opener = (content: React.ReactNode) =>
                          !interactive ? (
                            content
                          ) : rowHref ? (
                            <Link href={rowHref} className={ROW_LINK}>
                              {content}
                            </Link>
                          ) : (
                            <PlainButton
                              type="button"
                              className={ROW_LINK}
                              onClick={() => onRowClick?.(row)}
                            >
                              {content}
                            </PlainButton>
                          );
                        const gridCell = (column: string) =>
                          grid ? editableTableCellProps(grid, rowId, column) : undefined;
                        const cells = (
                          <>
                            {selectable && (
                              <TableCell
                                className={cn("w-10", ROW_CELL)}
                                onClick={(e) => e.stopPropagation()}
                                {...gridCell("select")}
                              >
                                <Checkbox
                                  {...(grid ? editableTableControlProps(grid) : undefined)}
                                  checked={checked}
                                  onCheckedChange={() => toggleOne(rowId)}
                                  aria-label={t("selectRow")}
                                />
                              </TableCell>
                            )}
                            {columns.map((col, index) => {
                              const cellClass = cn(
                                ROW_CELL,
                                alignClass[col.align ?? "left"],
                                followsNumbers(columns, index) && "pl-6",
                                col.className,
                              );
                              return col.editable ? (
                                <TableCell
                                  key={col.id}
                                  className={cn("relative", cellClass)}
                                  {...gridCell(col.id)}
                                >
                                  {col.cell(row)}
                                </TableCell>
                              ) : (
                                <DataTableCell key={col.id} className={cellClass}>
                                  {index === 0 ? opener(col.cell(row)) : col.cell(row)}
                                </DataTableCell>
                              );
                            })}
                            {rowActions && (
                              <TableCell
                                className={cn("text-right", ROW_CELL)}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <RowActions
                                  actions={rowActions(row)}
                                  menuLabel={rowName && t("rowActionsAria", { name: rowName(row) })}
                                  revealOnRowHover
                                />
                              </TableCell>
                            )}
                            {rowControl && (
                              <TableCell
                                className={cn("text-right", ROW_CELL, grid && "pr-3")}
                                onClick={(e) => e.stopPropagation()}
                                {...gridCell("actions")}
                              >
                                {rowControl.cell(row)}
                              </TableCell>
                            )}
                          </>
                        );
                        return renderRow ? (
                          renderRow(row, rowProps, cells)
                        ) : (
                          <TableRow key={rowId} {...rowProps}>
                            {cells}
                          </TableRow>
                        );
                      })}
                  {appendRow}
                </TableBody>
                {!error && !loading && columns.some((col) => col.footer !== undefined) && (
                  <TableFooter className={TOTALS_ROW}>
                    <TableRow className="hover:bg-transparent">
                      {selectable && <TableCell />}
                      {columns.map((col, index) => (
                        <TableCell
                          key={col.id}
                          className={cn(
                            alignClass[col.align ?? "left"],
                            followsNumbers(columns, index) && "pl-6",
                            col.className,
                            "h-auto bg-muted py-2.5 align-top",
                          )}
                        >
                          {col.footer}
                        </TableCell>
                      ))}
                      {trailingCols > 0 && <TableCell colSpan={trailingCols} />}
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            )}
          </div>
        )}
        {renderMobileRow && showMobile && (
          <div className="@3xl:hidden">
            {error ? (
              renderEmptyState()
            ) : loading ? (
              <>
                {sortableColumns.length > 0 && (
                  <div className="border-b pb-2">
                    <SkeletonInline className="h-control w-40 max-w-full align-top" />
                  </div>
                )}
                <SkeletonRows rows={SKELETON_ROWS} meta className="px-2" />
              </>
            ) : rows.length === 0 ? (
              <div className="min-w-0">{renderEmptyState()}</div>
            ) : (
              <>
                {sortableColumns.length > 0 && !externalMobileSort && (
                  <div className="flex flex-wrap items-center gap-2 border-b pb-2">
                    <Select
                      value={mobileSort?.id ?? DEFAULT_SORT}
                      onValueChange={(id) => {
                        setSort(id === DEFAULT_SORT ? [] : [{ id, dir: mobileSort?.dir ?? "asc" }]);
                        setPage(0);
                      }}
                    >
                      <SelectTrigger aria-label={t("sortOrder")} className="min-w-0 max-w-full">
                        <ArrowsDownUpIcon aria-hidden="true" className="text-muted-foreground" />
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={DEFAULT_SORT}>{t("defaultOrder")}</SelectItem>
                        {sortableColumns.map((col) => (
                          <SelectItem key={col.id} value={col.id}>
                            {columnName(col)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {mobileSort && (
                      <IconButton
                        type="button"
                        variant="outline"
                        label={t(mobileSort.dir === "asc" ? "sortAscending" : "sortDescending")}
                        onClick={() => {
                          setSort([
                            { id: mobileSort.id, dir: mobileSort.dir === "asc" ? "desc" : "asc" },
                            ...sort.slice(1),
                          ]);
                          setPage(0);
                        }}
                      >
                        {mobileSort.dir === "asc" ? (
                          <ArrowUpIcon aria-hidden="true" />
                        ) : (
                          <ArrowDownIcon aria-hidden="true" />
                        )}
                      </IconButton>
                    )}
                    {selectable && selectionMenu}
                  </div>
                )}
                <ul className="divide-border divide-y">
                  {rows.map((row) => (
                    <li key={getRowId(row)}>{renderMobileRow(row)}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {renderMobileRow && showMobile && !error && !loading && appendRow && (
          <div className="@3xl:hidden">
            <Table>
              <TableBody>{appendRow}</TableBody>
            </Table>
          </div>
        )}
        {/* H72: the footer is held so arriving rows never push the page down. */}
        {pageSize &&
          (loading || sorted.length > Math.min(pageSize, ...(pageSizeOptions ?? []))) && (
            <nav
              className="flex flex-wrap items-center justify-between gap-3 border-t p-3"
              aria-label={t("tablePagination")}
            >
              {pageSizeOptions && (
                <div className="flex items-center gap-2">
                  <label htmlFor={pageSizeId} className="text-muted-foreground text-xs">
                    {t("rowsPerPage")}
                  </label>
                  <Select
                    value={String(pageSize)}
                    onValueChange={(value) => {
                      setPreferredPageSize(Number(value));
                      setPage(0);
                    }}
                  >
                    <SelectTrigger id={pageSizeId} disabled={loading}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {pageSizeOptions.map((size) => (
                        <SelectItem key={size} value={String(size)}>
                          {size}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <span
                role="status"
                aria-live="polite"
                className={cn("text-muted-foreground text-xs tabular-nums", loading && "invisible")}
              >
                {t("rangeOfTotal", {
                  start: sorted.length ? current * pageSize + 1 : 0,
                  end: Math.min((current + 1) * pageSize, sorted.length),
                  total: sorted.length,
                })}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={loading || current === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  {t("previous")}
                </Button>
                <Button
                  variant="outline"
                  disabled={loading || current >= pageCount - 1}
                  onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                >
                  {t("next")}
                </Button>
              </div>
            </nav>
          )}
        {selectable && (
          <p role="status" aria-live="polite" className="sr-only">
            {t("selectionCount", { count: selectedCount })}
          </p>
        )}
      </div>
    </div>
  );
}
