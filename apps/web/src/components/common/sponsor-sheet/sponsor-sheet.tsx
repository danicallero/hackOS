"use client";

import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { subscribeViewedEdition } from "@/lib/viewed-edition";
import { companyName, SheetTable, type SheetTableProps } from "./sheet-table";
import type { SheetDraft, SheetRow } from "./types";

type TableProps<R extends SheetRow, D extends SheetDraft> = Pick<
  SheetTableProps<R, D>,
  | "stack"
  | "stackedLabels"
  | "columns"
  | "companyLabel"
  | "companies"
  | "onMove"
  | "moveErrorMessage"
  | "rows"
  | "loading"
  | "writable"
  | "rowName"
  | "rowActions"
  | "add"
>;

export interface SponsorSheetProps<R extends SheetRow, D extends SheetDraft>
  extends TableProps<R, D> {
  /** Prefixes element ids, persisted filters and keyboard navigation. */
  id: string;
  /** Page-wide controls: instructions, history and the settings gear (H71). */
  actions?: React.ReactNode;
  /**
   * The hosting page's heading, holding `actions` and the add button. Without it
   * they sit in the toolbar, so an embedding host brings no second header.
   */
  header?: (actions: React.ReactNode) => React.ReactNode;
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
  /** Returns true when the record has its own page, which replaces the detail. */
  openRecord?: (row: R, writable: boolean) => boolean;
  children?: React.ReactNode;
}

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
  openRecord,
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
    if (draft) document.getElementById(`${id}-draft-item`)?.focus();
    else if (add && enterpriseId !== undefined) setDraft(add.empty(enterpriseId));
  }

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
      {header?.(
        <>
          {actions}
          {!failure && addButton}
        </>,
      )}
      {notice}
      {failure ?? (
        <div className="space-y-4">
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
                    t("sheetFilteredCount", { shown: rows.length, total: allRows.length })}
                </span>
                {!header && actions}
                {!header && addButton}
              </div>
            }
          />
          <SheetTable
            {...table}
            grid={id}
            rows={rows}
            empty={
              hasFilters ? (
                <EmptyState
                  title={t("noFilteredResults")}
                  action={
                    <Button variant="outline" onClick={clearFilters}>
                      {t("clearFilters")}
                    </Button>
                  }
                />
              ) : (
                <EmptyState title={emptyTitle} />
              )
            }
            draft={draft}
            saving={saving}
            onDraftChange={setDraft}
            onInsert={insert}
            onCreate={create}
            onOpen={(row) => {
              if (!openRecord?.(row, table.writable(row))) setOpenId(row.id);
            }}
          />
        </div>
      )}
      {detailRow && (
        <Modal
          key={detailKey}
          open={detailOpen}
          onOpenChange={(open) => !open && setOpenId(null)}
          title={table.rowName(detailRow)}
          size="lg"
        >
          <dl className="divide-y divide-border/60">
            <div className="grid gap-x-4 gap-y-1 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
              <dt className="text-muted-foreground type-meta py-1">{table.companyLabel}</dt>
              <dd className="py-1 font-medium wrap-anywhere">
                {companyName(companies, detailRow)}
              </dd>
            </div>
            {columns.map((column) => (
              <div
                key={column.id}
                className="grid gap-x-4 gap-y-1 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]"
              >
                <dt className="text-muted-foreground type-meta py-1">{column.label}</dt>
                <dd
                  className="relative min-w-0 wrap-anywhere"
                  {...{
                    [`data-${id}-detail-cell`]: "true",
                    [`data-${id}-detail-row`]: detailRow.id,
                    [`data-${id}-detail-column`]: column.id,
                  }}
                >
                  {(column.detail ?? column.cell)(detailRow, {
                    writable: table.writable(detailRow),
                    grid: `${id}-detail`,
                  })}
                </dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
      {children}
    </div>
  );
}
