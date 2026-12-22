"use client";

import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** docs/ui-standard.md §3: arrows below 640 px. A direction without a callback is disabled. */
export function Pager({
  start,
  end,
  total,
  onPrevious,
  onNext,
  loading = false,
  leading,
  className,
}: {
  start: number;
  end: number;
  total: number;
  onPrevious?: () => void;
  onNext?: () => void;
  loading?: boolean;
  leading?: React.ReactNode;
  className?: string;
}) {
  const { t } = useLocale();
  return (
    <nav
      className={cn("flex items-center justify-between gap-3", className)}
      aria-label={t("tablePagination")}
    >
      {leading}
      <span
        role="status"
        aria-live="polite"
        className={cn("type-meta tabular-nums", loading && "invisible")}
      >
        {t("rangeOfTotal", { start, end, total })}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          className="max-sm:w-control max-sm:px-0"
          disabled={loading || !onPrevious}
          onClick={onPrevious}
        >
          <span className="max-sm:sr-only">{t("previous")}</span>
          <CaretLeftIcon aria-hidden="true" className="sm:hidden" />
        </Button>
        <Button
          variant="outline"
          className="max-sm:w-control max-sm:px-0"
          disabled={loading || !onNext}
          onClick={onNext}
        >
          <span className="max-sm:sr-only">{t("next")}</span>
          <CaretRightIcon aria-hidden="true" className="sm:hidden" />
        </Button>
      </div>
    </nav>
  );
}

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
  // docs/ui-standard.md §3
  if (total <= pageSize) return null;
  const end = Math.min(offset + pageSize, total);
  return (
    <Pager
      start={offset + 1}
      end={end}
      total={total}
      onPrevious={offset > 0 ? () => onOffsetChange(Math.max(0, offset - pageSize)) : undefined}
      onNext={end < total ? () => onOffsetChange(offset + pageSize) : undefined}
    />
  );
}
