import type { ComponentProps } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

/**
 * The button at the end of a field (docs/design/ui-standard.md §2). Its wash keeps the same gap to the
 * field on three sides and a corner concentric with it. The field needs `pr-10` and a `relative`
 * parent of its own height.
 */
export function FieldAction({
  className,
  ...props
}: Omit<ComponentProps<typeof IconButton>, "size" | "variant">) {
  return (
    <IconButton
      {...props}
      variant="ghost"
      size="icon-xs"
      className={cn(
        "absolute inset-y-1 right-1 z-raised h-auto w-auto aspect-square rounded-mark text-muted-foreground active:translate-y-0 [&_svg]:size-4",
        className,
      )}
    />
  );
}
