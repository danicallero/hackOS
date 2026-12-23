"use client";

import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretLineLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLineLeft";
import { CaretLineRightIcon } from "@phosphor-icons/react/dist/csr/CaretLineRight";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useSteadyPager } from "@/hooks/use-steady-pager";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Goes right after its list. The ends stay focusable, so the keyboard keeps its place. */
export function Pager({
  offset,
  pageSize,
  total,
  onOffsetChange,
  loading = false,
  leading,
}: {
  offset: number;
  pageSize: number;
  total: number;
  onOffsetChange: (offset: number) => void;
  loading?: boolean;
  leading?: React.ReactNode;
}) {
  const { t } = useLocale();
  const ref = useRef<HTMLElement>(null);
  useSteadyPager(ref, { start: offset, list: `${total}:${pageSize}`, settled: !loading });
  const last = Math.max(0, Math.ceil(total / pageSize) - 1) * pageSize;
  const atStart = loading || offset <= 0;
  const atEnd = loading || offset >= last;
  const jumps = last > pageSize;
  return (
    <nav ref={ref} className="list-pager" aria-label={t("tablePagination")}>
      {leading}
      <span
        role="status"
        aria-live="polite"
        className={cn("type-meta tabular-nums", loading && "invisible")}
      >
        {t("rangeOfTotal", {
          start: total ? offset + 1 : 0,
          end: Math.min(offset + pageSize, total),
          total,
        })}
      </span>
      <div className="ml-auto flex gap-2">
        {jumps && (
          <IconButton
            variant="outline"
            label={t("firstPage")}
            className="max-sm:hidden"
            aria-disabled={atStart}
            onClick={() => onOffsetChange(0)}
          >
            <CaretLineLeftIcon aria-hidden="true" />
          </IconButton>
        )}
        <Button
          variant="outline"
          className="max-sm:w-control max-sm:px-0 max-sm:has-[>svg:first-child]:pl-0"
          aria-disabled={atStart}
          onClick={() => onOffsetChange(Math.max(0, offset - pageSize))}
        >
          <CaretLeftIcon aria-hidden="true" />
          <span className="max-sm:sr-only">{t("previous")}</span>
        </Button>
        <Button
          variant="outline"
          className="max-sm:w-control max-sm:px-0 max-sm:has-[>svg:first-child]:pl-0"
          aria-disabled={atEnd}
          onClick={() => onOffsetChange(offset + pageSize)}
        >
          <span className="max-sm:sr-only">{t("next")}</span>
          <CaretRightIcon aria-hidden="true" />
        </Button>
        {jumps && (
          <IconButton
            variant="outline"
            label={t("lastPage")}
            className="max-sm:hidden"
            aria-disabled={atEnd}
            onClick={() => onOffsetChange(last)}
          >
            <CaretLineRightIcon aria-hidden="true" />
          </IconButton>
        )}
      </div>
    </nav>
  );
}

export function RangePager(props: {
  offset: number;
  pageSize: number;
  total: number;
  onOffsetChange: (offset: number) => void;
}) {
  if (props.total <= props.pageSize) return null;
  return <Pager {...props} />;
}
