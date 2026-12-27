import { cn } from "@/lib/utils";

/** `label` says both numbers in words for a screen reader. */
export function PartOfTotal({
  part,
  total,
  label,
  className,
}: {
  part: number;
  total: number;
  label: string;
  className?: string;
}) {
  if (total === 0) return <span className={cn("tabular-nums", className)}>0</span>;
  return (
    <span className={cn("tabular-nums", className)}>
      <span aria-hidden="true">
        {part}/{total}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
