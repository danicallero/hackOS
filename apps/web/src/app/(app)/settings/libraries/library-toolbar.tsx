"use client";

import { ListToolbar } from "@/components/common/list-toolbar";
import { useLocale } from "@/lib/i18n";
import { LibraryAddButton } from "./library-add-button";

export function LibraryToolbar({
  search,
  onSearchChange,
  searchLabel,
  count,
  addLabel,
  onAdd,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  searchLabel: string;
  count: number;
  /** Omitted when the catalog is not created here (categories are added by helpers). */
  addLabel?: string;
  onAdd?: () => void;
}) {
  const { t } = useLocale();
  return (
    <ListToolbar
      search={{ label: searchLabel, value: search, onValueChange: onSearchChange }}
      actions={addLabel && onAdd && <LibraryAddButton label={addLabel} onClick={onAdd} />}
      feedback={
        <p role="status" className="sr-only">
          {search.trim() && t("tableResultCount", { count })}
        </p>
      }
    />
  );
}
