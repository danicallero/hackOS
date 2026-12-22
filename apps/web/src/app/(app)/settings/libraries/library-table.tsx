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

const GRID = "library";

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

export function LibraryTable<T extends { id: number }>({
  columns,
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
}: {
  columns: Column<T>[];
  entries: T[];
  getName: (row: T) => string;
  loading: boolean;
  search: string;
  onClearSearch: () => void;
  error: string | null;
  errorTitle: string;
  onRetry: () => void;
  emptyTitle: string;
  onEdit?: (row: T) => void;
  rowActions: (row: T) => RowAction[];
  renderMobileRow?: (row: T) => React.ReactNode;
  appendRow?: React.ReactNode;
}) {
  return (
    <DataTable
      grid={GRID}
      appendRow={appendRow}
      tableClassName="min-w-[20rem]"
      columns={columns}
      data={entries}
      getRowId={(row) => String(row.id)}
      loading={loading}
      filteredEmpty={{ active: search.trim().length > 0, onClear: onClearSearch }}
      error={error ? { title: errorTitle, cause: error, onRetry } : undefined}
      empty={{ title: emptyTitle, art: "folder" }}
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
  );
}
