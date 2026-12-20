import { cn } from "@/lib/utils";

/**
 * A button whose look the caller owns: a row, cell, card or inline link that is
 * also an action. It never submits by accident and keeps the shared focus ring.
 * Anything that looks like a button is a `Button`.
 */
export function PlainButton({
  className,
  type = "button",
  ...props
}: React.ComponentProps<"button">) {
  return (
    <button
      type={type}
      className={cn(
        "cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed",
        className,
      )}
      {...props}
    />
  );
}
