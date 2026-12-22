import { cn } from "@/lib/utils";

/**
 * docs/ui-standard.md §4: under a field, the message takes the gap that already follows it, so a
 * form keeps its height when a field fails. A second line does add height.
 */
export function FieldError({
  id,
  standalone = false,
  className,
  children,
  slot,
}: {
  id?: string;
  /** Not under a field: takes its own room in the stack. */
  standalone?: boolean;
  className?: string;
  children: React.ReactNode;
  slot?: string;
}) {
  return (
    <span
      id={id}
      data-slot={slot}
      role="alert"
      className={cn("block text-xs text-destructive text-pretty", !standalone && "-mt-1.5 -mb-5", className)}
    >
      {children}
    </span>
  );
}
