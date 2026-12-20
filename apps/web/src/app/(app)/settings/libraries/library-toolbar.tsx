"use client";

import { ListToolbar } from "@/components/common/list-toolbar";
import { useLocale } from "@/lib/i18n";

export function LibraryToolbar({
  search,
  onSearchChange,
  searchLabel,
  count,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  searchLabel: string;
  count: number;
}) {
  const { t } = useLocale();
  return (
    <ListToolbar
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
