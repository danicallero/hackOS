import { cn } from "@/lib/utils";

/** Without a `label` it only repeats a figure shown beside it, so assistive technology skips it. */
export function Meter({
  share,
  label,
  className,
}: {
  /** 0–1. */
  share: number;
  label?: string;
  className?: string;
}) {
  const percent = Math.min(100, Math.max(0, share * 100));
  return (
    <span
      {...(label
        ? {
            role: "meter",
            "aria-label": label,
            "aria-valuemin": 0,
            "aria-valuemax": 100,
            "aria-valuenow": Math.round(percent),
          }
        : { "aria-hidden": true })}
      data-slot="meter"
      className={cn("bg-border block h-1 w-full overflow-hidden rounded-full", className)}
    >
      <span className="bg-primary block h-full rounded-full" style={{ width: `${percent}%` }} />
    </span>
  );
}
