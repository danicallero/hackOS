"use client";

import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Nothing is cut while writing: a text over its limit says by how much. */
export function TextLength({ length, max }: { length: number; max: number }) {
  const { t } = useLocale();
  const over = length - max;
  if (length === 0) return null;
  return (
    <p className={cn("tabular-nums", over > 0 && "text-destructive")}>
      {over > 0
        ? t("campaignPieceTextOver", { count: over })
        : t("campaignPieceTextLength", { length, max })}
    </p>
  );
}
