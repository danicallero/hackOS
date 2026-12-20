"use client";

import { PencilIcon } from "@phosphor-icons/react/dist/csr/Pencil";
import Link from "next/link";
import { editableTableControlProps } from "@/components/common/editable-table-grid";
import { IconButton } from "@/components/common/icon-button";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import type { Button } from "@/components/ui/button";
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
  // docs/ui-standard.md §3: every row shows the same pencil, then "⋯"; a word here varied by row and language.
  const content = <PencilIcon aria-hidden="true" />;
  const editButton = (props: Omit<React.ComponentProps<typeof Button>, "variant" | "size">) => (
    <IconButton
      variant="ghost"
      {...editableTableControlProps(grid)}
      {...props}
      size="icon-xs"
      label={label}
    />
  );
  return (
    <div className="flex items-center justify-end gap-0.5">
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
      <RowActions
        menuOnly={!icons}
        slots={icons ? 3 : 1}
        menuLabel={t("rowActionsAria", { name })}
        actions={actions}
      />
    </div>
  );
}
