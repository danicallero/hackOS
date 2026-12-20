"use client";

import { type Column, DataTable } from "@/components/common/data-table";
import { InlineTextCell } from "@/components/common/editable-cells";
import {
  EDITABLE_ROW_ACTIONS_WIDTH,
  EditableRowActions,
} from "@/components/common/editable-row-actions";
import type { RowAction } from "@/components/common/row-actions";
import type { Translate } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { LibraryAddButton } from "./library-add-button";

const GRID = "library";

/** The name of a catalog entry, renamed in place. */
export function libraryNameColumn<T extends { id: number; name: string }>(
  t: Translate,
  {
    maxLength,
    errorMessage,
    errorTitle,
    onRename,
  }: {
    maxLength: number;
    errorMessage: string;
    errorTitle: string;
    onRename: (row: T, name: string) => Promise<void>;
  },
): Column<T> {
  return {
    id: "name",
    header: t("name"),
    sortValue: (row) => row.name.toLowerCase(),
    className: "font-medium",
    editable: true,
    cell: (row) => (
      <InlineTextCell
        grid={GRID}
        multiline
        fieldLabel={t("name")}
        maxLength={maxLength}
        errorMessage={errorMessage}
        errorTitle={errorTitle}
        value={row.name}
        onSave={async (next) => {
          const name = next.replace(/\s+/g, " ").trim();
          if (!name) {
            toast.error(t("fieldRequired"), errorTitle);
            return false;
          }
          if (name !== row.name) await onRename(row, name);
          return true;
        }}
      />
    ),
  };
}

/** Every catalog's list: names edited in place or an edit action, then merge and delete. */
export function LibraryTable<T extends { id: number }>({
  columns,
  entries,
  getName,
  loading,
  search,
  onClearSearch,
  error,
  onRetry,
  emptyTitle,
  onEdit,
  rowActions,
  renderMobileRow,
  add,
}: {
  columns: Column<T>[];
  entries: T[];
  getName: (row: T) => string;
  loading: boolean;
  search: string;
  onClearSearch: () => void;
  error: string | null;
  onRetry: () => void;
  emptyTitle: string;
  /** For entries with more to edit than the name. */
  onEdit?: (row: T) => void;
  rowActions: (row: T) => RowAction[];
  renderMobileRow?: (row: T) => React.ReactNode;
  /** Omitted when the catalog is not created here (categories are added by helpers). */
  add?: { label: string; onClick: () => void };
}) {
  return (
    <div className="space-y-2">
      <DataTable
        grid={GRID}
        tableClassName="min-w-[20rem]"
        columns={columns}
        data={entries}
        getRowId={(row) => String(row.id)}
        loading={loading}
        filteredEmpty={{ active: search.trim().length > 0, onClear: onClearSearch }}
        error={error ? { message: error, onRetry } : undefined}
        empty={{ title: emptyTitle }}
        rowControl={{
          width: EDITABLE_ROW_ACTIONS_WIDTH,
          cell: (row) => (
            <EditableRowActions
              icons
              grid={GRID}
              name={getName(row)}
              onEdit={onEdit && (() => onEdit(row))}
              actions={rowActions(row)}
            />
          ),
        }}
        renderMobileRow={renderMobileRow}
      />
      {add && <LibraryAddButton label={add.label} onClick={add.onClick} />}
    </div>
  );
}
