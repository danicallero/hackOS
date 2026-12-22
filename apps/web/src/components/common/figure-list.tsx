import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Figure {
  /** Needed when two rows can share a label. */
  id?: string;
  label: string;
  value: ReactNode;
  /** Background class of the matching chart series. */
  swatch?: string;
}

export function FigureList({
  items,
  size = "default",
  divided = size === "default",
  className,
}: {
  items: readonly Figure[];
  size?: "default" | "sm";
  divided?: boolean;
  className?: string;
}) {
  const small = size === "sm";
  const swatched = items.some((item) => item.swatch);
  return (
    <dl
      className={cn(
        divided ? "divide-y divide-border/60" : "grid gap-y-1",
        small ? "text-sm" : "text-muted-foreground",
        className,
      )}
    >
      {items.map(({ id, label, value, swatch }) => (
        <div
          key={id ?? label}
          className={cn(
            "flex items-baseline justify-between gap-4",
            divided && (small ? "py-1.5" : "py-2"),
          )}
        >
          <dt className="flex min-w-0 items-center gap-2 text-sm wrap-anywhere">
            {swatched && (
              <span
                aria-hidden="true"
                className={cn("size-2.5 shrink-0 rounded-full", swatch ?? "invisible")}
              />
            )}
            {label}
          </dt>
          <dd
            className={cn(
              "text-foreground tabular-nums",
              small ? !divided && "font-medium" : "text-base",
            )}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
