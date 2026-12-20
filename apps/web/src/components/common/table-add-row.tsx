"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { IconButton } from "@/components/common/icon-button";
import { PlainButton } from "@/components/common/plain-button";
import { TableCell, TableRow } from "@/components/ui/table";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** A cell inside `TableDraftRow`, avoiding direct `ui/table` imports in feature modules. */
export { TableCell as TableDraftCell };

/**
 * docs/ui-standard.md §3: the "+" under a table that appends an empty row. It
 * shows on hover or focus, and always on touch or under an empty table.
 */
export function TableAddRow({
  label,
  colSpan,
  onClick,
  disabled,
  empty,
}: {
  label: string;
  colSpan: number;
  onClick: () => void;
  disabled?: boolean;
  empty?: boolean;
}) {
  return (
    <TableRow className="border-b-0 hover:bg-transparent">
      <TableCell colSpan={colSpan} className="p-0">
        <PlainButton
          type="button"
          disabled={disabled}
          onClick={onClick}
          className={cn(
            "button-interaction text-muted-foreground flex min-h-10 w-full items-center gap-2 rounded-control px-2 type-label",
            "opacity-0 hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100",
            empty && "opacity-100",
          )}
        >
          <PlusIcon aria-hidden="true" className="size-4" />
          {label}
        </PlainButton>
      </TableCell>
    </TableRow>
  );
}

/** The row being written. Enter saves from any field and Escape drops it. */
export function TableDraftRow({
  onSave,
  onCancel,
  saving,
  ready = true,
  children,
}: {
  onSave: () => void;
  onCancel: () => void;
  saving?: boolean;
  ready?: boolean;
  /** One `TableCell` per column, without the actions cell. */
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <TableRow
      data-draft-row=""
      className="hover:bg-transparent"
      onKeyDown={(event) => {
        // An open list inside the row takes Escape first and marks it handled.
        if (event.defaultPrevented) return;
        if (event.key === "Escape") onCancel();
        if (event.key === "Enter" && !event.shiftKey && ready && !saving) {
          const target = event.target as HTMLElement;
          if (!target.matches("input, textarea")) return;
          event.preventDefault();
          onSave();
        }
      }}
    >
      {children}
      <TableCell className="w-px">
        <div className="flex justify-end gap-1">
          <IconButton
            size="icon-xs"
            label={t("save")}
            disabled={!ready}
            loading={saving}
            onClick={onSave}
          >
            <CheckIcon aria-hidden="true" />
          </IconButton>
          <IconButton
            size="icon-xs"
            label={t("cancel")}
            variant="ghost"
            disabled={saving}
            onClick={onCancel}
          >
            <XIcon aria-hidden="true" />
          </IconButton>
        </div>
      </TableCell>
    </TableRow>
  );
}
