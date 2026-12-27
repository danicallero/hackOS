import type { ComponentProps } from "react";
import { CompactLabels } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** H8, H55: adjacent actions wrap as a group when translations or narrow viewports need room. */
export function ActionGroup({ className, ...props }: ComponentProps<"div">) {
  return (
    <CompactLabels value={true}>
      <div
        data-slot="action-group"
        className={cn("flex flex-wrap items-center gap-(--space-related)", className)}
        {...props}
      />
    </CompactLabels>
  );
}
