"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { PlainButton } from "@/components/common/plain-button";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/**
 * The hairline between two rows, which reveals a "+" on hover or focus and
 * opens a draft row exactly there (H59, H72).
 */
export function InsertRowDivider({
  colSpan,
  label,
  onInsert,
  className,
}: {
  colSpan: number;
  label: string;
  onInsert: () => void;
  className?: string;
}) {
  return (
    <TableRow className={cn("group/insert border-0 hover:bg-transparent", className)}>
      <TableCell colSpan={colSpan} className="relative h-0 border-0 p-0">
        <PlainButton
          type="button"
          onClick={onInsert}
          aria-label={label}
          title={label}
          className="button-interaction absolute inset-x-0 top-1/2 z-raised flex h-control-xs -translate-y-1/2 cursor-pointer items-center gap-1 px-3 opacity-0 transition-opacity group-hover/insert:opacity-100 focus-visible:opacity-100"
        >
          <span className="bg-primary text-primary-foreground flex size-control-xs shrink-0 items-center justify-center rounded-full">
            <PlusIcon aria-hidden="true" className="size-3" />
          </span>
          <span className="bg-primary/40 h-px flex-1" />
        </PlainButton>
      </TableCell>
    </TableRow>
  );
}
