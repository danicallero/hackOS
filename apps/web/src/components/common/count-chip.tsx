import { cn } from "@/lib/utils";

/**
 * Digits sit on the neighbouring text's baseline: a title pair aligns by baseline
 * (`heading-pair`), and `pt-[2px]` drops the digits ~1px so a chip centred beside
 * 13-14 px labels lands on theirs. A count beside a label (nav item, tab, heading); states use `StatusBadge`. */
export function CountChip({ children, className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="count-chip"
      className={cn(
        "bg-surface-inset text-muted-foreground border-border inline-flex h-5 min-w-5 shrink-0 items-center justify-center gap-1 rounded-full border px-1.5 pt-[2px] text-xs leading-none font-medium tabular-nums",
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
