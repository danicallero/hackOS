"use client";

import Link from "next/link";
import { editableTableControlProps } from "@/components/common/editable-table-grid";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

/** `rowControl` width that fits the labelled edit action and its menu. */
export const EDITABLE_ROW_ACTIONS_WIDTH = "w-28";

/** Trailing cell of an editable table: a labelled edit action, if the row has one, then the rest in a menu. */
export function EditableRowActions({
  grid,
  name,
  actions,
  ...edit
}: {
  grid: string;
  name: string;
  actions: RowAction[];
} & ({ href: string } | { onEdit?: (trigger: HTMLButtonElement) => void })) {
  const { t } = useLocale();
  const shared = {
    variant: "ghost" as const,
    size: "sm" as const,
    "aria-label": t("editRowAria", { name }),
    ...editableTableControlProps(grid),
  };
  return (
    <div className="flex items-center justify-end gap-1">
      {"href" in edit ? (
        <Button {...shared} asChild>
          <Link href={edit.href}>{t("edit")}</Link>
        </Button>
      ) : edit.onEdit ? (
        <Button {...shared} onClick={(event) => edit.onEdit?.(event.currentTarget)}>
          {t("edit")}
        </Button>
      ) : null}
      <RowActions menuOnly menuLabel={t("rowActionsAria", { name })} actions={actions} />
    </div>
  );
}
