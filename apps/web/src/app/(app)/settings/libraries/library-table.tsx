"use client";

import type { Column } from "@/components/common/data-table";
import { DataTable } from "@/components/common/data-table";

export function LibraryTable<T extends { id: number }>({
  columns,
  entries,
  loading,
  search,
  onClearSearch,
  error,
  onRetry,
  emptyTitle,
  rowActions,
}: {
  columns: Column<T>[];
  entries: T[];
  loading: boolean;
  search: string;
  onClearSearch: () => void;
  error: string | null;
  onRetry: () => void;
  emptyTitle: string;
  rowActions: NonNullable<React.ComponentProps<typeof DataTable<T>>["rowActions"]>;
}) {
  return (
    <DataTable
      columns={columns}
      data={entries}
      getRowId={(row) => String(row.id)}
      loading={loading}
      filteredEmpty={{ active: search.trim().length > 0, onClear: onClearSearch }}
      error={error ? { message: error, onRetry } : undefined}
      empty={{ title: emptyTitle }}
      rowActions={rowActions}
    />
  );
}
