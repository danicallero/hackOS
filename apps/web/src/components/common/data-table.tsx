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

/** Narrow lists have no column headers to click: a square field picker with a direction toggle, for a toolbar (H55). */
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

/**
 * Next sort after activating a column header. A plain click sorts by that
 * column alone (asc → desc → off); Shift+click adds it as a further key, or
 * cycles/removes it while keeping the other keys, so "best grade first, then
 * earliest published" is two keys applied in order.
 */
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

/** Orders rows by each key in turn; ties on every key keep their incoming order. */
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
  /** Cell renderer. */
  cell: (row: T) => React.ReactNode;
  /** Return a comparable value to make the column sortable. */
  sortValue?: (row: T) => string | number;
  /** Sortable without a `sortValue`: the order comes from the server (see `sort`). */
  sortable?: boolean;
  /** Cell of the totals row that closes the table, over all of `data`; any column with one adds the row. Not shown by `renderMobileRow`. */
  footer?: React.ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
  headerClassName?: string;
  /** e.g. "w-40". Any column with a width switches the table to fixed layout so widths stay put across pages and sorts; columns without one share the rest. */
  width?: string;
  /** The cell is an inline editor (`editable-cells`), which owns its focus and overflow; needs `grid`. */
  editable?: boolean;
  /** Accessible column name when the visual header is not plain text. */
  sortLabel?: string;
  /**
   * Marks a static attribute of the record (type, group, location) and gives the value
   * `hideConstantColumns` compares across rows. Never set it on a status or a live
   * figure: those stay visible even when every row happens to share them.
   */
  attribute?: (row: T) => unknown;
}

/**
 * Columns whose value is the same on every row (docs/ui-standard.md §3): that
 * value says nothing about any one record. The first column names the record
 * and always stays; a column with no `value` or `sortValue` cannot be judged.
 */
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

/** A cell that renders nothing: blank cells are blank, never a dash (docs/ui-standard.md §3). */
function isBlank(node: React.ReactNode): boolean {
  if (node === null || node === undefined || node === false || node === "") return true;
  return Array.isArray(node) && node.every(isBlank);
}

/**
 * Columns blank on every row say nothing about any record, so they take no room
 * (docs/ui-standard.md §3). The first column names the record and always stays,
 * as do columns that close the table with a total or edit in place. A column's
 * `attribute` is its value when it has one, since a cell may wrap a blank value.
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
  /** Additional row rendered after the data, including when the list is empty. */
  appendRow?: React.ReactNode;
  /**
   * Editable table: open on the page under a tinted header, with spreadsheet
   * keyboard navigation between cells. The value is the data-attribute prefix
   * the inline editors of `editable` columns are given as their own `grid`.
   */
  grid?: string;
  data: T[];
  getRowId: (row: T) => string;
  /** Context actions per row: icon buttons, overflowing into "⋯". */
  rowActions?: (row: T) => RowAction[];
  /** Names the row's "⋯" so each menu is told apart by assistive tech and voice control. */
  rowName?: (row: T) => string;
  /** Trailing cell for what is not a context action (drag handle, a primary claim button). */
  rowControl?: {
    /** e.g. "w-12"; must fit the widest control. */
    width: string;
    cell: (row: T) => React.ReactNode;
  };
  /** The whole row opens this; the first cell is a real button. */
  onRowClick?: (row: T) => void;
  /**
   * The whole row opens this record; the first cell is a real link. A null row falls
   * back to `onRowClick`, or stays inert without one.
   */
  getRowHref?: (row: T) => string | null;
  /** Hides `attribute` columns whose value is the same on every row (docs/ui-standard.md §3). */
  hideConstantColumns?: boolean;
  /** Render a drill-down row for narrow screens instead of the table. */
  renderMobileRow?: (row: T) => React.ReactNode;
  /** Enable client-side pagination at this page size. */
  pageSize?: number;
  pageSizeOptions?: readonly number[];
  loading?: boolean;
  /** The rows have a `ROW_META` line, so placeholder rows are as tall (no jump on load). */
  skeletonMeta?: boolean;
  empty?: {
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
  /** Persistent mutation feedback that leaves the current rows available. */
  mutationError?: { message: string; onRetry?: () => void };
  className?: string;
  /** Extra classes for the table itself, e.g. a min width so a fixed layout scrolls instead of squeezing flexible columns. */
  tableClassName?: string;
  /** Enable row selection via checkboxes. */
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (ids: Set<string>) => void;
  /** Extra ways to select, beside the header checkbox (for example, by score). */
  selectionMenu?: React.ReactNode;
  /** The page shows `SortMenu` in its own toolbar, so the narrow layout omits its sort row. */
  externalMobileSort?: boolean;
  /**
   * Opt in to this table's search/sort/page and window scroll position
   * surviving a trip to a detail page and back in browser history.
   * Must be unique per table instance on the page (e.g. "audit-list").
   */
  stateKey?: string;
  /**
   * Server-ordered rows: the table shows this sort and reports header clicks
   * through `onSortChange` instead of reordering `data` itself. Mark the
   * sortable columns with `sortable`.
   */
  sort?: readonly SortKey[];
  onSortChange?: (sort: SortKey[]) => void;
  /** Fires with the current search/sort-applied (but not yet paginated) row
   *  order — lets a caller page through rows in the order actually on
   *  screen, e.g. prev/next inside a detail modal. */
  onVisibleRowsChange?: (rows: T[]) => void;
  /** Replaces the row element, e.g. with a sortable row; it must render a `DataTableRow` with `key={getRowId(row)}`. */
  renderRow?: (
    row: T,
    props: { className?: string; onClick?: (event: React.MouseEvent) => void },
    cells: React.ReactNode,
  ) => React.ReactNode;
}

/** Room an unsized column keeps in a fixed layout, in rem. */
const FLEXIBLE_COLUMN_MIN_REM = 14;
const PERCENT_COLUMN_MIN_REM = 9;

/**
 * A fixed layout hands unsized columns only the leftover width, which reaches
 * zero in a narrow container and lets their content run under the next
 * column. Flooring the table makes it scroll instead.
 */
function fixedLayoutMinWidth(
  columns: readonly { width?: string }[],
  fixedRem: number,
): string | undefined {
  if (!columns.some((col) => col.width)) return undefined;
  let rem = fixedRem;
  for (const col of columns) {
    const spacing = col.width?.match(/(?:^|\s)w-(\d+(?:\.\d+)?)(?:\s|$)/);
    // A percentage column scales with the table, so it needs a smaller floor;
    // counting it as unsized forced tables with several of them to scroll.
    const percent = /(?:^|\s)w-\[\d+%\](?:\s|$)/.test(col.width ?? "");
    rem += spacing
      ? Number(spacing[1]) / 4
      : percent
        ? PERCENT_COLUMN_MIN_REM
        : FLEXIBLE_COLUMN_MIN_REM;
  }
  return `${rem}rem`;
}

/** Width of the actions column by the most slots any row uses; the table is
 *  fixed-layout in places, where a column does not grow to fit its buttons. */
const ACTIONS_WIDTH = [
  { className: "w-12", rem: 3 },
  { className: "w-12", rem: 3 },
  { className: "w-20", rem: 5 },
  { className: "w-28", rem: 7 },
] as const;
/** Fits the longest translated label of a `showLabel` action. */
const LABELLED_ACTION_WIDTH = { className: "w-48", rem: 12 } as const;

/** The rule that sets a totals row apart from the hairlines between records. */
export const TOTALS_ROW = "border-t-2 border-t-foreground bg-muted font-normal";

const alignClass = { left: "text-left", right: "text-right", center: "text-center" } as const;

/**
 * Rows are 40 px for one line and 56 for a name over its meta (docs/ui-standard.md §2);
 * a cell marks its meta line with `ROW_META` to get the taller row.
 */
/** The row element a `renderRow` replacement renders. */
export const DataTableRow = TableRow;

export const ROW_CELL = "h-10 py-1 has-[[data-row-meta]]:h-14";

/** The muted line under a row's name; makes the row an identity row. */
export const ROW_META = {
  "data-row-meta": "",
  className: "text-muted-foreground block truncate text-meta",
} as const;
const ROW_LINK =
  "block w-full min-w-0 rounded-control text-left outline-none focus-visible:ring-2 focus-visible:ring-ring";
/** Loading keeps the table's geometry with this many placeholder rows. */
const SKELETON_ROWS = 8;
const INTERACTIVE =
  "a,button,input,select,textarea,label,[role=checkbox],[role=menuitem],[role=switch]";

/** A click that lands on a control in the row, or ends a text selection, is not "open the row". */
function opensRow(event: React.MouseEvent) {
  const target = event.target as Element | null;
  if (target?.closest(INTERACTIVE)) return false;
  return !window.getSelection()?.toString();
}

/** A column after a right-aligned one needs room, or its text reads as part of the number. */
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

/** Container width (px) at which the table replaces the mobile list; matches Tailwind's `@3xl`. */
const TABLE_MIN_WIDTH = 768;

/**
 * Whether the container is wide enough for the table layout. `null` until
 * measured (server render, first client render), so the markup hydrates
 * identically; callers render both layouts, CSS-switched, until it resolves.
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

/**
 * One table for the whole app. Columns are described declaratively (header +
 * cell renderer + optional sortValue), and sorting, pagination, row actions,
 * loading and empty states are all built in and prop-driven — so every list
 * (containers, users, applications, queue…) looks and behaves the same. Search
 * belongs to `ListToolbar` above the table. It never assumes a data shape:
 * `cell`/`sortValue` are
 * callbacks over your row type. Routes can provide `renderMobileRow` for a
 * narrow-screen drill-down list while keeping the sortable table on wider
 * screens.
 */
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
  // Keys for columns that are hidden or no longer sortable drop out.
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
  // Every row of the data, not only the page, so paging never moves columns.
  const allRowActions = rowActions ? data.map(rowActions) : [];
  const actionsWidth = allRowActions.some((actions) => actions.some((a) => a.showLabel))
    ? LABELLED_ACTION_WIDTH
    : ACTIONS_WIDTH[
        // A draft row saves and cancels from this column.
        Math.max(appendRow ? 2 : 0, ...allRowActions.map(tableRowActionSlots))
      ];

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
    return filteredEmpty?.active ? (
      <EmptyState
        art="filters"
        title={filteredEmpty?.title ?? t("noFilteredResults")}
        action={
          <Button type="button" variant="outline" onClick={filteredEmpty.onClear}>
            {t("clearFilters")}
          </Button>
        }
      />
    ) : (
      <EmptyState
        art={empty?.art ?? "list"}
        title={empty?.title ?? t("nothingToShow")}
        description={empty?.description}
        action={empty?.action}
      />
    );
  }

  return (
    <div className={cn("min-w-0 space-y-4", renderMobileRow && "@container", className)}>
      {/* docs/ui-standard.md §3: every table is open on the page, like Room configuration. */}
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
            {isEmpty && !appendRow ? (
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
                            // Tailwind spacing: w-12 is 3rem.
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
                              // The arrow leads a right-aligned label, so the label ends where its numbers do.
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
                            // ARIA expects aria-sort on the primary key's header only.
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
                                {/* Once a sort exists, hint that Shift+click adds a tiebreaker. */}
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
                  {error ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={colCount} className="p-4">
                        <ContextualError message={error.message} onRetry={error.onRetry} />
                      </TableCell>
                    </TableRow>
                  ) : loading ? (
                    Array.from({ length: SKELETON_ROWS }, (_, i) => `skeleton-row-${i}`).map(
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
                  ) : (
                    rows.map((row) => {
                      const rowId = getRowId(row);
                      const checked = selectable && selectedIds?.has(rowId);
                      const rowHref = getRowHref?.(row) ?? null;
                      // A row without a page of its own falls back to `onRowClick`, when given.
                      const interactive =
                        opensRecords && (rowHref !== null || !getRowHref || Boolean(onRowClick));
                      const rowProps = {
                        className: cn("group/row", interactive && "cursor-pointer"),
                        // Row navigation is a router.push: prefetch the record on intent.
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
                      // docs/ui-standard.md §3: the first cell is the row's real link, so
                      // keyboard and assistive tech reach the record without a chevron.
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
                    })
                  )}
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
              <div className="p-4">
                <ContextualError message={error.message} onRetry={error.onRetry} />
              </div>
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
                  // Narrow lists have no column headers to click, so the same
                  // persisted sort is exposed as a field picker + direction.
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
        {/* While loading, the footer is held so rows arriving never push the page down (H72). */}
        {pageSize && (sorted.length > pageSize || pageSizeOptions || loading) && (
          <nav
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 border-t p-3",
              renderMobileRow &&
                pageSizeOptions?.length &&
                sorted.length <= Math.min(...pageSizeOptions) &&
                "@max-3xl:hidden",
            )}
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
              {t("paginationSummary", {
                start: sorted.length ? current * pageSize + 1 : 0,
                end: Math.min((current + 1) * pageSize, sorted.length),
                total: sorted.length,
                page: current + 1,
                pages: pageCount,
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
