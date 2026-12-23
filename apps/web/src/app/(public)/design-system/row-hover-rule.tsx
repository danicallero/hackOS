"use client";

import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Guideline } from "./doc-kit";

/** Drawn as if the pointer were on the button. */
function HoveredRow({ whole }: { whole: boolean }) {
  const { t } = useLocale();
  return (
    <div inert className="w-full divide-y border-y">
      {["Open Campus", "LocalLens"].map((title, index) => (
        <div
          key={title}
          className={cn(
            "list-row flex min-h-12 items-center gap-3",
            whole && index === 0 && "bg-row-hover",
          )}
        >
          <span
            className={cn(
              "min-w-0 flex-1 py-2.5 type-row-title",
              !whole && index === 0 && "bg-row-hover",
            )}
          >
            {title}
          </span>
          <Button variant="outline">{t("remove")}</Button>
        </div>
      ))}
    </div>
  );
}

export const ROW_HOVER_RULE: Guideline = {
  rule: "dsRuleRowHover",
  why: "dsRuleRowHoverWhy",
  do: { text: "dsRuleRowHoverDo", demo: <HoveredRow whole /> },
  dont: { text: "dsRuleRowHoverDont", demo: <HoveredRow whole={false} /> },
};
