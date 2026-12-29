"use client";

import { ListToolbar } from "@/components/common/list-toolbar";
import { MergeSelectionButton } from "@/components/common/merge-dialog";
import { useLocale } from "@/lib/i18n";

/** The list's own "+" adds an entry, also on a phone (docs/design/ui-standard.md §3). */
export function LibraryToolbar({
  search,
  onSearchChange,
  searchLabel,
  count,
  selection,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  searchLabel: string;
  count: number;
  selection?: { count: number; onMerge: () => void; onClear: () => void };
}) {
  const { t } = useLocale();
  return (
    <ListToolbar
      selection={
        selection && {
          count: selection.count,
          onClear: selection.onClear,
          actions: <MergeSelectionButton onClick={selection.onMerge} />,
        }
      }
      search={{
        label: searchLabel,
        value: search,
        onValueChange: onSearchChange,
        className: "@2xl:max-w-100",
      }}
      feedback={
        <p role="status" className="sr-only">
          {search.trim() && t("tableResultCount", { count })}
        </p>
      }
    />
  );
}
