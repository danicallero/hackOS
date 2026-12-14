"use client";

import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

/** Previous/Next pager with the "start–end of total" range, for tables that show one server page. */
export function RangePager({
  offset,
  pageSize,
  total,
  onOffsetChange,
}: {
  offset: number;
  pageSize: number;
  total: number;
  onOffsetChange: (offset: number) => void;
}) {
  const { t } = useLocale();
  if (total === 0) return null;
  const rangeEnd = Math.min(offset + pageSize, total);
  return (
    <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-muted-foreground text-xs">
        {t("rangeOfTotal", { start: offset + 1, end: rangeEnd, total })}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={offset === 0}
          onClick={() => onOffsetChange(Math.max(0, offset - pageSize))}
        >
          {t("previous")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={rangeEnd >= total}
          onClick={() => onOffsetChange(offset + pageSize)}
        >
          {t("next")}
        </Button>
      </div>
    </div>
  );
}
