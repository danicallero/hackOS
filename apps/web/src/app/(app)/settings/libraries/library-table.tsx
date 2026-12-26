"use client";

import { type Column, DataTable } from "@/components/common/data-table";
import { InlineTextCell } from "@/components/common/editable-cells";
import {
  EDITABLE_ROW_ACTIONS_WIDTH,
  EditableRowActions,
} from "@/components/common/editable-row-actions";
import type { RowAction } from "@/components/common/row-actions";
import type { Translate } from "@/lib/i18n";

const GRID = "library";
const PAGE_SIZE = 50;

export interface LibrarySelection {
  ids: Set<string>;
  onChange: (ids: Set<string>) => void;
}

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
    className: "type-row-title",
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
        required
        parse={(name) => name.replace(/\s+/g, " ").trim()}
        onSave={async (name) => {
          await onRename(row, name);
          return true;
        }}
      />
    ),
  };
}

export function LibraryTable<T extends { id: number }>({
  columns,
  label,
  entries,
  getName,
  loading,
  search,
  onClearSearch,
  error,
  errorTitle,
  onRetry,
  emptyTitle,
  onEdit,
  rowActions,
  renderMobileRow,
  appendRow,
  selection,
}: {
  columns: Column<T>[];
  label: string;
  entries: T[];
  getName: (row: T) => string;
  loading: boolean;
  search: string;
  onClearSearch: () => void;
  error: unknown;
  errorTitle: string;
  onRetry: () => Promise<unknown>;
  emptyTitle: string;
  onEdit?: (row: T) => void;
  rowActions: (row: T) => RowAction[];
  renderMobileRow?: (row: T) => React.ReactNode;
  appendRow?: React.ReactNode;
  /** Values that merge: rows can be picked, and their actions sit in "⋯". */
  selection?: LibrarySelection;
}) {
  return (
    <DataTable
      label={label}
      grid={GRID}
      appendRow={appendRow}
      tableClassName="min-w-[20rem]"
      selectable={Boolean(selection)}
      selectedIds={selection?.ids}
      onSelectionChange={selection?.onChange}
      rowName={getName}
      columns={columns}
      data={entries}
      getRowId={(row) => String(row.id)}
      loading={loading}
      pageSize={PAGE_SIZE}
      filteredEmpty={{ active: search.trim().length > 0, onClear: onClearSearch }}
      error={error ? { title: errorTitle, cause: error, onRetry } : undefined}
      empty={{ title: emptyTitle, art: "folder" }}
      rowControl={{
        // The new row keeps its Save and Discard in this column.
        width: !selection ? EDITABLE_ROW_ACTIONS_WIDTH : appendRow ? "w-20" : "w-12",
        cell: (row) => (
          <EditableRowActions
            icons={!selection}
            grid={GRID}
            name={getName(row)}
            onEdit={onEdit && (() => onEdit(row))}
            actions={rowActions(row)}
          />
        ),
      }}
      renderMobileRow={renderMobileRow}
    />
  );
}
