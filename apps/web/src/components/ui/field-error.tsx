import { cn } from "@/lib/utils";

/**
 * docs/design/ui-standard.md §4: a field that keeps `data-error-room` under it lends that room to the
 * message, so the form keeps its height when it fails. Anywhere else the message takes its own.
 */
export function FieldError({
  id,
  className,
  children,
  slot,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
  slot?: string;
}) {
  return (
    <span
      id={id}
      data-slot={slot}
      role="alert"
      className={cn(
        "block text-xs text-destructive text-pretty [[data-error-room]>&]:-mt-1.5 [[data-error-room]>&]:-mb-5",
        className,
      )}
    >
      {children}
    </span>
  );
}
