"use client";

import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretLineLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLineLeft";
import { CaretLineRightIcon } from "@phosphor-icons/react/dist/csr/CaretLineRight";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { useSteadyPager } from "@/hooks/use-steady-pager";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Enter or leaving the field goes to the page: a phone's number pad has no Enter. */
function PageField({
  page,
  pages,
  onPageChange,
}: {
  page: number;
  pages: number;
  onPageChange: (page: number) => void;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    // The next number typed replaces the page just opened.
    if (draft === null && field.current === document.activeElement)
      field.current?.setSelectionRange(0, String(page).length);
  }, [draft, page]);
  const go = () => {
    setDraft(null);
    if (!draft) return;
    const target = Math.min(Math.max(1, Number(draft)), pages);
    if (target !== page) onPageChange(target);
  };
  return (
    <div className="ml-auto flex items-center gap-2 type-meta whitespace-nowrap tabular-nums max-sm:gap-1">
      <span aria-hidden="true" className="max-sm:hidden">
        {t("pagerPage")}
      </span>
      <Input
        ref={field}
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="go"
        aria-label={t("pageOfTotal", { page, total: pages })}
        className="px-1 text-center"
        style={{ width: `calc(${Math.max(2, String(pages).length)}ch + 1.25rem)` }}
        value={draft ?? String(page)}
        data-inline-editor={draft === null ? undefined : ""}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ""))}
        onBlur={go}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            go();
          } else if (event.key === "Escape") setDraft(null);
        }}
      />
      <span aria-hidden="true">{t("pagerTotal", { total: pages })}</span>
    </div>
  );
}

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
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const last = (pages - 1) * pageSize;
  const atStart = loading || offset <= 0;
  const atEnd = loading || offset >= last;
  const jumps = last > pageSize;
  return (
    <nav ref={ref} className="list-pager" aria-label={t("tablePagination")}>
      {leading}
      <span
        role="status"
        aria-live="polite"
        className={cn("type-meta whitespace-nowrap tabular-nums", loading && "invisible")}
      >
        {t("rangeOfTotal", {
          start: total ? offset + 1 : 0,
          end: Math.min(offset + pageSize, total),
          total,
        })}
      </span>
      {!loading && pages > 1 && (
        <PageField
          page={Math.min(Math.floor(offset / pageSize) + 1, pages)}
          pages={pages}
          onPageChange={(page) => onOffsetChange((page - 1) * pageSize)}
        />
      )}
      <div className={cn("flex gap-2", (loading || pages === 1) && "ml-auto")}>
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
