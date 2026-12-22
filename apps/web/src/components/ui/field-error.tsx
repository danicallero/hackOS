import { cn } from "@/lib/utils";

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
    <p
      id={id}
      data-slot={slot}
      role="alert"
      className={cn("pb-2 text-sm text-destructive", className)}
    >
      {children}
    </p>
  );
}
