import { focusOutline } from "@/components/ui/field-styles";
import { cn } from "@/lib/utils";

/**
 * For a row, cell, card or inline link that is also an action. Anything that looks like a button is
 * a `Button`.
 */
export function PlainButton({
  className,
  type = "button",
  ...props
}: React.ComponentProps<"button">) {
  return (
    <button
      type={type}
      className={cn("cursor-pointer disabled:cursor-not-allowed", focusOutline, className)}
      {...props}
    />
  );
}
