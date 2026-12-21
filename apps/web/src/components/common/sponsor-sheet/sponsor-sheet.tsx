"use client";

import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useEffect, useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { InlineSelectCell } from "@/components/common/editable-cells";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow } from "@/components/common/mobile-row";
import type { RowAction } from "@/components/common/row-actions";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { TableAddRow, TableDraftCell, TableDraftRow } from "@/components/common/table-add-row";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useHeldList } from "@/hooks/use-held-list";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { subscribeViewedEdition } from "@/lib/viewed-edition";
import type { SheetAdd, SheetColumn, SheetCompany, SheetDraft, SheetRow } from "./types";

export function companyName(companies: SheetCompany[], row: SheetRow): string {
  return (
    companies.find((company) => company.id === row.enterpriseId)?.name ?? row.enterpriseName ?? ""
  );
}

interface TableProps<R extends SheetRow, D extends SheetDraft> {
  columns: SheetColumn<R, D>[];
  companyLabel: string;
  companies: SheetCompany[];
  /** Moves a record to another of the viewer's companies, from its detail. */
  onMove?: (row: R, enterpriseId: number) => Promise<void>;
  moveErrorMessage?: string;
  rows: R[];
  loading: boolean;
  writable: (row: R) => boolean;
  rowName: (row: R) => string;
  rowActions?: (row: R) => RowAction[];
  add?: SheetAdd<D>;
}

export interface SponsorSheetProps<R extends SheetRow, D extends SheetDraft>
  extends TableProps<R, D> {
  /** Prefixes element ids, persisted filters and keyboard navigation. */
  id: string;
  /** Page-wide controls: instructions, history and the settings gear (H71). */
  actions?: React.ReactNode;
  /**
   * The hosting page's heading: `actions` are its secondary actions, the add button its primary. Without it
   * they sit in the toolbar, so an embedding host brings no second header.
   */
  header?: (actions: React.ReactNode, create: React.ReactNode) => React.ReactNode;
  notice?: React.ReactNode;
  /** Replaces the sheet when its records cannot be read. */
  failure?: React.ReactNode;
  searchLabel: string;
  searchText: (value: R | D) => string;
  filters?: FilterDefinition[];
  passes?: (value: R | D) => boolean;
  onClearFilters?: () => void;
  /** Applies the company filter from a link into the page. */
  companyId?: number;
  emptyTitle: string;
  /** Edit cells and create records directly in the sheet. */
  inlineEditing?: boolean;
  /** The record's own page, which replaces the detail; null keeps the detail. */
  recordHref?: (row: R, writable: boolean) => string | null;
  children?: React.ReactNode;
}

const DETAIL_ROW =
  "grid gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-baseline";

/**
 * A planning sheet where each company keeps its rows and, once shared, reads the
 * others' (H71). Content only: the hosting page owns the layout and heading.
 */
export function SponsorSheet<R extends SheetRow, D extends SheetDraft>({
  id,
  actions,
  header,
  notice,
  failure,
  searchLabel,
  searchText,
  filters = [],
  passes,
  onClearFilters,
  companyId,
  emptyTitle,
  recordHref,
  inlineEditing = false,
  children,
  ...table
}: SponsorSheetProps<R, D>) {
  const { t } = useLocale();
  const isMobile = useIsMobile();
  const { add, companies, columns, rows: allRows } = table;
  const [query, setQuery] = usePersistedState(`${id}-list:q`, "");
  const [companyFilter, setCompanyFilter] = usePersistedState<string[]>(`${id}-list:company`, []);
  const [draft, setDraft] = useState<D | null>(null);
  const [saving, setSaving] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  useUnsavedChangesGuard(Boolean(draft && add?.dirty(draft)));

  useEffect(() => {
    if (companyId !== undefined) setCompanyFilter([String(companyId)]);
  }, [companyId, setCompanyFilter]);
  useEffect(
    () =>
      subscribeViewedEdition(() => {
        setDraft(null);
        setOpenId(null);
      }),
    [],
  );

  // `companies` can be only the writable ones, while shared rows bring others (H71).
  const listed = new Map(companies.map((company) => [company.id, company.name]));
  for (const row of allRows)
    if (!listed.has(row.enterpriseId)) listed.set(row.enterpriseId, companyName(companies, row));
  const manyCompanies = listed.size > 1;
  const order = new Map(companies.map((company, index) => [company.id, index]));
  const needle = normalizeSearchText(query.trim());
  // A remembered company filter must not hide rows from a user who cannot see its control.
  const activeCompanies = manyCompanies ? companyFilter : [];
  const matches = (value: R | D, name: string) =>
    (passes?.(value) ?? true) &&
    (activeCompanies.length === 0 || activeCompanies.includes(String(value.enterpriseId))) &&
    (!needle || normalizeSearchText(`${searchText(value)} ${name}`).includes(needle));
  const rows = allRows
    .filter((row) => matches(row, companyName(companies, row)))
    .sort(
      (a, b) =>
        (order.get(a.enterpriseId) ?? companies.length) -
          (order.get(b.enterpriseId) ?? companies.length) ||
        a.enterpriseId - b.enterpriseId ||
        a.id - b.id,
    );
  // H55: an edit that stops matching the filters keeps its row.
  const held = useHeldList(rows, (row) => row.id, {
    scope: JSON.stringify([needle, activeCompanies, filters.map((filter) => filter.value)]),
    source: allRows,
  });
  const hasFilters =
    Boolean(needle) || activeCompanies.length > 0 || filters.some((f) => f.value.length > 0);
  const opened = allRows.find((row) => row.id === openId);
  const { open: detailOpen, value: detailRow, key: detailKey } = useOverlayPresence(opened);

  function clearFilters() {
    setQuery("");
    setCompanyFilter([]);
    onClearFilters?.();
    document.getElementById(`${id}-search`)?.focus();
  }

  function insert(enterpriseId = add?.companies[0]?.id) {
    if (add && enterpriseId !== undefined && !draft) setDraft(add.empty(enterpriseId));
  }

  const hrefOf = (row: R) => recordHref?.(row, table.writable(row)) ?? null;
  const openRow = (row: R) => setOpenId(row.id);

  // docs/ui-standard.md §3: rows only read; a record changes in its detail. The record's
  // name leads the row, so the company column can hide when every row shares it.
  const readOnly = (column: SheetColumn<R, D>): Column<R> => ({
    id: column.id,
    header: column.label,
    width: column.width,
    editable: inlineEditing,
    attribute: column.attribute,
    cell: (row) =>
      inlineEditing && column.detail
        ? column.detail(row, { writable: table.writable(row), grid: id, inPanel: false })
        : column.cell(row),
  });
  const named = columns.find((column) => column.name) ?? columns[0];
  const tableColumns: Column<R>[] = [
    ...(named ? [readOnly(named)] : []),
    {
      id: "company",
      header: table.companyLabel,
      editable: inlineEditing,
      attribute: (row) => row.enterpriseId,
      cell: (row) => <span className="block truncate">{companyName(companies, row)}</span>,
    },
    ...columns.filter((column) => column !== named).map(readOnly),
  ];

  async function create() {
    if (!draft || !add) return;
    setSaving(true);
    try {
      await add.create(draft);
      // The new row must not vanish behind the filters it does not match.
      if (!matches(draft, companyName(companies, { id: 0, enterpriseId: draft.enterpriseId })))
        clearFilters();
      setDraft(null);
    } catch (error) {
      toast.error(apiErrorText(error, t, add.errorMessage), add.errorTitle(draft));
    } finally {
      setSaving(false);
    }
  }

  const companyFilters: FilterDefinition[] = manyCompanies
    ? [
        {
          id: "company",
          label: table.companyLabel,
          icon: BuildingsIcon,
          type: "multiple",
          value: companyFilter,
          onChange: setCompanyFilter,
          options: [...listed].map(([companyId, label]) => ({
            value: String(companyId),
            label,
            count: allRows.filter((row) => row.enterpriseId === companyId).length,
          })),
        },
      ]
    : [];

  const addButton =
    add &&
    (isMobile ? (
      <IconButton label={add.label} disabled={!add.companies.length} onClick={() => insert()}>
        <PlusIcon aria-hidden="true" />
      </IconButton>
    ) : (
      <Button disabled={!add.companies.length} onClick={() => insert()}>
        <PlusIcon aria-hidden="true" className="size-4" />
        {add.label}
      </Button>
    ));

  return (
    <div className="min-w-0 space-y-(--page-section-gap)">
      {header?.(actions, !failure && addButton)}
      {notice}
      {failure ?? (
        <div className="space-y-4">
          {/* A first-time empty replaces the toolbar too (docs/ui-standard.md §3). */}
          {(!header || table.loading || allRows.length > 0) && (
            <ListToolbar
              search={{
                id: `${id}-search`,
                label: searchLabel,
                value: query,
                onValueChange: setQuery,
              }}
              filters={[...filters, ...companyFilters]}
              actions={
                <div className="flex items-center justify-end gap-2">
                  <span
                    role="status"
                    aria-live="polite"
                    className="text-muted-foreground text-xs whitespace-nowrap tabular-nums"
                  >
                    {hasFilters &&
                      t("sheetFilteredCount", { shown: held.items.length, total: allRows.length })}
                  </span>
                  {!header && actions}
                  {!header && addButton}
                </div>
              }
            />
          )}
          <DataTable
            columns={tableColumns}
            appendRow={
              inlineEditing && add && !isMobile ? (
                draft ? (
                  <TableDraftRow
                    onSave={() => void create()}
                    onCancel={() => setDraft(null)}
                    saving={saving}
                    ready={add.ready(draft)}
                  >
                    {tableColumns.map((tableColumn) => (
                      <TableDraftCell key={tableColumn.id}>
                        {tableColumn.id !== "company" ? (
                          columns
                            .find((column) => column.id === tableColumn.id)
                            ?.draft?.({
                              draft,
                              autoFocusId: `${id}-draft-item`,
                              patch: (patch) => setDraft({ ...draft, ...patch }),
                              onKeyDown: () => {},
                            })
                        ) : add.companies.length > 1 ? (
                          <Select
                            value={String(draft.enterpriseId)}
                            onValueChange={(value) =>
                              setDraft({ ...draft, enterpriseId: Number(value) })
                            }
                          >
                            <SelectTrigger className="w-full" aria-label={table.companyLabel}>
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
                          add.companies[0]?.name
                        )}
                      </TableDraftCell>
                    ))}
                  </TableDraftRow>
                ) : (
                  <TableAddRow
                    label={add.label}
                    colSpan={tableColumns.length + 1}
                    disabled={!add.companies.length}
                    empty={held.items.length === 0}
                    onClick={() => insert()}
                  />
                )
              ) : undefined
            }
            data={held.items}
            hideConstantColumns={!inlineEditing}
            getRowId={(row) => String(row.id)}
            getRowHref={recordHref ? hrefOf : undefined}
            onRowClick={inlineEditing ? undefined : openRow}
            rowName={table.rowName}
            rowActions={table.rowActions}
            loading={table.loading}
            empty={{ title: emptyTitle }}
            filteredEmpty={{ active: hasFilters, onClear: clearFilters }}
            renderMobileRow={(row) => (
              <MobileLinkRow
                title={table.rowName(row)}
                {...(hrefOf(row)
                  ? { href: hrefOf(row) as string }
                  : { onOpen: () => openRow(row) })}
              >
                {manyCompanies && <span>{companyName(companies, row)}</span>}
              </MobileLinkRow>
            )}
          />
        </div>
      )}
      {detailRow && (
        <SidePanelEditor
          key={detailKey}
          open={detailOpen}
          onOpenChange={(open) => !open && setOpenId(null)}
          title={table.rowName(detailRow)}
          size="wide"
        >
          <dl className="divide-y divide-border/60">
            <div className={DETAIL_ROW}>
              <dt className="text-muted-foreground type-meta">{table.companyLabel}</dt>
              <dd className="relative min-w-0 wrap-anywhere">
                {table.onMove && table.writable(detailRow) && add && add.companies.length > 1 ? (
                  <InlineSelectCell
                    grid={`${id}-detail`}
                    errorMessage={table.moveErrorMessage ?? ""}
                    errorTitle={table.rowName(detailRow)}
                    framed
                    fieldLabel={table.companyLabel}
                    value={String(detailRow.enterpriseId)}
                    options={add.companies.map((company) => String(company.id))}
                    labelForOption={(value) =>
                      companyName(companies, { ...detailRow, enterpriseId: Number(value) })
                    }
                    onSave={async (next) => {
                      await table.onMove?.(detailRow, Number(next));
                      return true;
                    }}
                  />
                ) : (
                  <span className="block py-1">{companyName(companies, detailRow)}</span>
                )}
              </dd>
            </div>
            {columns.map((column) => (
              <div key={column.id} className={DETAIL_ROW}>
                <dt className="text-muted-foreground type-meta">{column.label}</dt>
                <dd
                  className="relative min-w-0 wrap-anywhere"
                  {...{
                    [`data-${id}-detail-cell`]: "true",
                    [`data-${id}-detail-row`]: detailRow.id,
                    [`data-${id}-detail-column`]: column.id,
                  }}
                >
                  {column.detail
                    ? column.detail(detailRow, {
                        writable: table.writable(detailRow),
                        grid: `${id}-detail`,
                        inPanel: true,
                      })
                    : column.cell(detailRow)}
                </dd>
              </div>
            ))}
          </dl>
        </SidePanelEditor>
      )}
      {draft && add && (!inlineEditing || isMobile) && (
        <SidePanelEditor
          open
          onOpenChange={(open) => !open && !saving && setDraft(null)}
          title={add.label}
          footer={
            <>
              <Button variant="outline" disabled={saving} onClick={() => setDraft(null)}>
                {t("cancel")}
              </Button>
              <Button disabled={!add.ready(draft)} loading={saving} onClick={() => void create()}>
                {t("save")}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {add.companies.length > 1 && (
              <div className="space-y-(--space-related)">
                <label htmlFor={`${id}-draft-company`} className="type-label">
                  {table.companyLabel}
                </label>
                <Select
                  value={String(draft.enterpriseId)}
                  onValueChange={(value) => setDraft({ ...draft, enterpriseId: Number(value) })}
                >
                  <SelectTrigger id={`${id}-draft-company`} className="w-full">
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
              </div>
            )}
            {columns
              .filter((column) => column.draft)
              .map((column) => (
                <div key={column.id} className="space-y-(--space-related)">
                  <span className="type-label block">{column.label}</span>
                  {column.draft?.({
                    draft,
                    autoFocusId: `${id}-draft-item`,
                    patch: (patch) => setDraft({ ...draft, ...patch }),
                    onKeyDown: (event) => {
                      if (event.key !== "Enter" || event.shiftKey) return;
                      event.preventDefault();
                      if (add.ready(draft) && !saving) void create();
                    },
                  })}
                </div>
              ))}
          </div>
        </SidePanelEditor>
      )}
      {children}
    </div>
  );
}
