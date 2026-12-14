"use client";

import { ArrowsOutSimpleIcon } from "@phosphor-icons/react/dist/csr/ArrowsOutSimple";
import { Fragment } from "react";
import { InlineSelectCell } from "@/components/common/editable-cells";
import { IconButton } from "@/components/common/icon-button";
import { InsertRowDivider } from "@/components/common/insert-row-divider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type {
  SheetAdd,
  SheetColumn,
  SheetCompany,
  SheetDraft,
  SheetRow,
  SheetSelection,
} from "./types";

/** Below this table width each row stacks into one block. */
const STACK = {
  "3xl": {
    table: "table-fixed @max-3xl:block",
    hidden: "@max-3xl:hidden",
    block: "@max-3xl:block",
    head: "@max-3xl:sr-only",
    row: "align-top @max-3xl:grid @max-3xl:grid-cols-[minmax(0,1fr)_auto] @max-3xl:gap-x-2 @max-3xl:py-2",
    cell: "@max-3xl:px-1 @max-3xl:py-0.5",
    wide: "@max-3xl:col-span-2",
    select: "@max-3xl:w-fit",
    actions: "@max-3xl:col-start-2 @max-3xl:row-start-1",
    label: "hidden @max-3xl:block",
  },
  "5xl": {
    table: "table-fixed @max-5xl:block",
    hidden: "@max-5xl:hidden",
    block: "@max-5xl:block",
    head: "@max-5xl:sr-only",
    row: "align-top @max-5xl:grid @max-5xl:grid-cols-[minmax(0,1fr)_auto] @max-5xl:gap-x-2 @max-5xl:py-2",
    cell: "@max-5xl:px-1 @max-5xl:py-0.5",
    wide: "@max-5xl:col-span-2",
    select: "@max-5xl:w-fit",
    actions: "@max-5xl:col-start-2 @max-5xl:row-start-1",
    label: "hidden @max-5xl:block",
  },
} as const;

export type SheetStack = keyof typeof STACK;

const CELL = "relative align-top whitespace-normal wrap-anywhere";

export interface SheetTableProps<R extends SheetRow, D extends SheetDraft> {
  grid: string;
  stack: SheetStack;
  /** Stacked rows name each value, for sheets whose values do not speak for themselves. */
  stackedLabels?: boolean;
  columns: SheetColumn<R, D>[];
  companyLabel: string;
  companies: SheetCompany[];
  onMove?: (row: R, enterpriseId: number) => Promise<void>;
  moveErrorMessage?: string;
  rows: R[];
  loading: boolean;
  empty: React.ReactNode;
  writable: (row: R) => boolean;
  rowName: (row: R) => string;
  rowActions?: (row: R) => React.ReactNode;
  selection?: SheetSelection<R>;
  add?: SheetAdd<D>;
  draft: D | null;
  saving: boolean;
  onDraftChange: (draft: D | null) => void;
  onInsert: (enterpriseId: number) => void;
  onCreate: () => void;
  onOpen: (row: R) => void;
}

export function companyName(companies: SheetCompany[], row: SheetRow): string {
  return (
    companies.find((company) => company.id === row.enterpriseId)?.name ?? row.enterpriseName ?? ""
  );
}

function SheetBodyRow<R extends SheetRow, D extends SheetDraft>({
  row,
  groupStart,
  ...props
}: SheetTableProps<R, D> & { row: R; groupStart: boolean }) {
  const { t } = useLocale();
  const { grid, columns, companies, add, onMove, selection } = props;
  const stack = STACK[props.stack];
  const writable = props.writable(row);
  const name = props.rowName(row);
  const cellProps = (column: string) => ({
    [`data-${grid}-cell`]: "true",
    [`data-${grid}-row`]: row.id,
    [`data-${grid}-column`]: column,
  });

  return (
    <TableRow className={cn(stack.row, groupStart && "border-t-border border-t")}>
      <TableCell className={cn(CELL, stack.cell, "font-medium")} {...cellProps("company")}>
        <div className="flex items-start gap-2">
          {selection?.selectable(row) && (
            <Checkbox
              className="mt-1.5"
              aria-label={selection.rowLabel(row)}
              checked={selection.ids.has(String(row.id))}
              onCheckedChange={(checked) => {
                const next = new Set(selection.ids);
                if (checked) next.add(String(row.id));
                else next.delete(String(row.id));
                selection.onChange(next);
              }}
            />
          )}
          <div className="min-w-0 flex-1">
            {onMove && writable && add && add.companies.length > 1 ? (
              <InlineSelectCell
                grid={grid}
                errorMessage={props.moveErrorMessage ?? ""}
                errorTitle={name}
                wrap
                className={cn("-mx-1", stack.select)}
                fieldLabel={props.companyLabel}
                value={String(row.enterpriseId)}
                options={add.companies.map((company) => String(company.id))}
                labelForOption={(id) =>
                  companyName(companies, { ...row, enterpriseId: Number(id) })
                }
                onSave={async (next) => {
                  await onMove(row, Number(next));
                  return true;
                }}
              />
            ) : (
              <span className="block py-1">{companyName(companies, row)}</span>
            )}
          </div>
        </div>
      </TableCell>
      {columns.map((column) => (
        <TableCell
          key={column.id}
          className={cn(CELL, stack.cell, stack.wide)}
          {...cellProps(column.id)}
        >
          {props.stackedLabels && (
            <span className={cn("text-muted-foreground type-meta", stack.label)}>
              {column.label}
            </span>
          )}
          {column.cell(row, { writable, grid })}
        </TableCell>
      ))}
      <TableCell className={cn(CELL, stack.cell, stack.actions, "text-right")}>
        <div className="flex justify-end gap-1">
          <IconButton
            variant="ghost"
            size="icon-sm"
            label={t("sheetOpenRow", { name })}
            onClick={() => props.onOpen(row)}
          >
            <ArrowsOutSimpleIcon className="size-4" aria-hidden="true" />
          </IconButton>
          {props.rowActions?.(row)}
        </div>
      </TableCell>
    </TableRow>
  );
}

/** A row that does not exist yet, laid out in the same columns as the rest. */
function SheetDraftRow<R extends SheetRow, D extends SheetDraft>({
  draft,
  add,
  ...props
}: SheetTableProps<R, D> & { draft: D; add: SheetAdd<D> }) {
  const { t } = useLocale();
  const stack = STACK[props.stack];
  const ready = add.ready(draft) && !props.saving;
  const cancel = () => props.onDraftChange(null);
  const lastField = props.columns.findLast((column) => column.draft)?.id;

  const context = {
    draft,
    autoFocusId: `${props.grid}-draft-item`,
    patch: (patch: Partial<D>) => props.onDraftChange({ ...draft, ...patch }),
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.key === "Escape") cancel();
      if (event.key !== "Enter" || event.shiftKey) return;
      event.preventDefault();
      if (ready) props.onCreate();
    },
  };

  return (
    <TableRow className={cn(stack.row, "bg-muted/40 hover:bg-muted/40")}>
      <TableCell className={cn(CELL, stack.cell, stack.wide, "font-medium")}>
        {add.companies.length > 1 ? (
          <Select
            value={String(draft.enterpriseId)}
            onValueChange={(value) => context.patch({ enterpriseId: Number(value) } as Partial<D>)}
          >
            <SelectTrigger size="sm" className="w-full" aria-label={props.companyLabel}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {add.companies.map((company) => (
                <SelectItem key={company.id} value={String(company.id)}>
                  {company.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="block py-1">{add.companies[0]?.name}</span>
        )}
      </TableCell>
      {props.columns.map((column) => (
        <TableCell
          key={column.id}
          className={cn(CELL, stack.cell, stack.wide, !column.draft && stack.hidden)}
        >
          {column.draft?.(context)}
          {column.id === lastField && (
            <div className="flex gap-2 pt-2">
              <Button size="sm" disabled={!ready} loading={props.saving} onClick={props.onCreate}>
                {t("addAction")}
              </Button>
              <Button size="sm" variant="ghost" disabled={props.saving} onClick={cancel}>
                {t("cancel")}
              </Button>
            </div>
          )}
        </TableCell>
      ))}
      <TableCell className={stack.hidden} />
    </TableRow>
  );
}

export function SheetTable<R extends SheetRow, D extends SheetDraft>(props: SheetTableProps<R, D>) {
  const { t } = useLocale();
  const { rows, columns, add, draft, selection, companies } = props;
  const stack = STACK[props.stack];
  const span = columns.length + 2;
  const draftRow = draft && add && <SheetDraftRow {...props} key="draft" draft={draft} add={add} />;
  const draftHasGroup = rows.some((row) => row.enterpriseId === draft?.enterpriseId);
  const selectable = selection ? rows.filter(selection.selectable).map((r) => String(r.id)) : [];
  const allSelected = selectable.length > 0 && selectable.every((id) => selection?.ids.has(id));

  return (
    <div className="@container">
      <Table className={stack.table}>
        <colgroup className={stack.hidden}>
          <col className="w-[14%]" />
          {columns.map((column) => (
            <col key={column.id} className={column.width} />
          ))}
          <col className={props.rowActions ? "w-22" : "w-14"} />
        </colgroup>
        <TableHeader className={stack.head}>
          <TableRow className="hover:bg-transparent">
            <TableHead>
              <span className="flex items-center gap-2">
                {selection && selectable.length > 0 && (
                  <Checkbox
                    aria-label={selection.allLabel}
                    checked={allSelected}
                    onCheckedChange={(checked) =>
                      selection.onChange(new Set(checked ? selectable : []))
                    }
                  />
                )}
                {props.companyLabel}
              </span>
            </TableHead>
            {columns.map((column) => (
              <TableHead key={column.id} className="whitespace-normal">
                {column.label}
              </TableHead>
            ))}
            <TableHead className="text-right">
              <span className="sr-only">{t("actionsColumn")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={stack.block}>
          {props.loading &&
            [0, 1, 2].map((index) => (
              <TableRow key={index} className={cn("hover:bg-transparent", stack.block)}>
                <TableCell colSpan={span} className={stack.block}>
                  <Skeleton className="h-6 w-full" />
                </TableCell>
              </TableRow>
            ))}
          {rows.map((row, index) => {
            const groupEnd = rows[index + 1]?.enterpriseId !== row.enterpriseId;
            const insertable = add?.companies.some((company) => company.id === row.enterpriseId);
            return (
              <Fragment key={row.id}>
                <SheetBodyRow
                  {...props}
                  row={row}
                  groupStart={index > 0 && rows[index - 1]?.enterpriseId !== row.enterpriseId}
                />
                {groupEnd && draft?.enterpriseId === row.enterpriseId && draftRow}
                {groupEnd && !draft && add && insertable && (
                  <InsertRowDivider
                    className={stack.hidden}
                    colSpan={span}
                    label={add.insertLabel(companyName(companies, row))}
                    onInsert={() => props.onInsert(row.enterpriseId)}
                  />
                )}
              </Fragment>
            );
          })}
          {!draftHasGroup && draftRow}
          {!props.loading && rows.length === 0 && !draft && (
            <TableRow className={cn("hover:bg-transparent", stack.block)}>
              <TableCell colSpan={span} className={cn("p-0", stack.block)}>
                {props.empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
