"use client";

// H36

import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const FILL = {
  empty: "",
  part: "bg-[linear-gradient(90deg,currentColor_50%,transparent_50%)]",
  complete: "bg-current",
} as const;

/** How far the evaluation is. It is never pressed, so it never looks like a button. */
export function SheetProgress({
  untouched,
  left,
  complete,
  total,
}: {
  untouched: boolean;
  /** Required answers still missing. */
  left: number;
  complete: boolean;
  total: number | null;
}) {
  const { t } = useLocale();
  const state = complete ? "complete" : untouched ? "empty" : "part";
  return (
    <p className="flex min-w-0 items-center gap-x-4 text-sm">
      <span
        role="status"
        className={cn(
          "inline-flex items-center gap-(--space-related) transition-colors",
          { empty: "text-muted-foreground", part: "text-warning", complete: "text-success" }[state],
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "size-2.5 shrink-0 rounded-full border-[1.5px] border-current",
            FILL[state],
          )}
        />
        {state === "part" && left > 0
          ? t(left === 1 ? "answersLeftOne" : "answersLeftOther", { count: left })
          : t(
              {
                empty: "evaluationEmpty",
                part: "evaluationUnfinished",
                complete: "evaluationComplete",
              }[state] as "evaluationEmpty",
            )}
      </span>
      {total !== null && (
        <span className="type-section-title tabular-nums">{t("totalOutOf100", { total })}</span>
      )}
    </p>
  );
}
