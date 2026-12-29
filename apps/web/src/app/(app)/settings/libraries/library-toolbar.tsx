"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MergeSelectionButton } from "@/components/common/merge-dialog";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

export function LibraryToolbar({
  search,
  onSearchChange,
  searchLabel,
  count,
  add,
  selection,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  searchLabel: string;
  count: number;
  /**
   * Omitted when the catalog is not created here (helpers add categories). Only where the list is
   * cards: a table has its own "+" under the last row (docs/design/ui-standard.md §3).
   */
  add?: { label: string; onClick: () => void };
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
        className: add ? "w-auto min-w-0 flex-1 @2xl:max-w-100" : "@2xl:max-w-100",
      }}
      actions={
        add && (
          <Button type="button" className="shrink-0 @3xl:hidden" onClick={add.onClick}>
            <PlusIcon aria-hidden="true" />
            <span aria-hidden="true" className="@min-[32rem]:hidden">
              {t("addAction")}
            </span>
            <span className="@max-[32rem]:sr-only">{add.label}</span>
          </Button>
        )
      }
      feedback={
        <p role="status" className="sr-only">
          {search.trim() && t("tableResultCount", { count })}
        </p>
      }
    />
  );
}
