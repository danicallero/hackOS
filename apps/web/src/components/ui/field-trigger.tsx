import { pickerTrigger } from "@/components/ui/field-styles";
import { cn } from "@/lib/utils";

/** docs/design-web.md § Lists that open: a field, not a button, so it neither fills nor shrinks. */
export function FieldTrigger({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-slot="field-trigger"
      className={cn(pickerTrigger, className)}
      {...props}
    />
  );
}
