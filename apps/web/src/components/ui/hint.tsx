import { cn } from "@/lib/utils";

/** Goes before a tall control and after a short one. Name its `id` in the control's `aria-describedby`. */
export function Hint({ className, ...props }: React.ComponentProps<"p">) {
  return <p className={cn("type-meta text-pretty", className)} {...props} />;
}
