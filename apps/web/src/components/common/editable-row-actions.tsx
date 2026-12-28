"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import Link from "next/link";
import { editableTableControlProps } from "@/components/common/editable-table-grid";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import type { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";

export const EDITABLE_ROW_ACTIONS_WIDTH = "w-28";

/** `icons` suits rows with so few actions that a menu would only hide them. */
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
  // docs/design/ui-standard.md §3: an icon, because a word varied in width by row and language.
  const content = <PencilSimpleIcon aria-hidden="true" />;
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
