"use client";

import { PencilIcon } from "@phosphor-icons/react/dist/csr/Pencil";
import Link from "next/link";
import { editableTableControlProps } from "@/components/common/editable-table-grid";
import { IconButton } from "@/components/common/icon-button";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** `rowControl` width that fits the edit action and its menu, or three icons. */
export const EDITABLE_ROW_ACTIONS_WIDTH = "w-28";

/**
 * Trailing cell of an editable table: the edit action, if the row has one, then the rest.
 * Labelled edit and a menu by default; `icons` shows every action side by side, for rows
 * with so few that a menu would only hide them.
 */
export function EditableRowActions({
  grid,
  name,
  actions,
  icons = false,
  ...edit
}: {
  grid: string;
  name: string;
  actions: RowAction[];
  icons?: boolean;
} & ({ href: string } | { onEdit?: (trigger: HTMLButtonElement) => void })) {
  const { t } = useLocale();
  const label = t("editRowAria", { name });
  const content = icons ? <PencilIcon aria-hidden="true" /> : t("edit");
  const editButton = (props: Omit<React.ComponentProps<typeof Button>, "variant" | "size">) => {
    const shared = { variant: "ghost" as const, ...editableTableControlProps(grid), ...props };
    return icons ? (
      <IconButton {...shared} size="icon-sm" label={label} />
    ) : (
      <Button {...shared} size="sm" aria-label={label} />
    );
  };
  return (
    <div className={cn("flex items-center justify-end", icons ? "gap-0.5" : "gap-1")}>
      {"href" in edit
        ? editButton({
            asChild: true,
            children: (
              <Link href={edit.href} aria-label={label}>
                {content}
              </Link>
            ),
          })
        : edit.onEdit &&
          editButton({
            onClick: (event) => edit.onEdit?.(event.currentTarget),
            children: content,
          })}
      <RowActions menuOnly={!icons} menuLabel={t("rowActionsAria", { name })} actions={actions} />
    </div>
  );
}
