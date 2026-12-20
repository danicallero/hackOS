"use client";

import Link from "next/link";
import { Children, isValidElement, type ReactNode, useEffect, useRef } from "react";
import { CountChip } from "@/components/common/count-chip";
import { PageLayout } from "@/components/common/page-layout";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * 3–5 facts under a record's title (docs/ui-standard.md §1, T2): spacing
 * separates them, never a "·". Empty facts are dropped.
 */
export function KeyFacts({ children, className }: { children: ReactNode; className?: string }) {
  const facts = Children.toArray(children).filter((fact) => fact !== "");
  if (facts.length === 0) return null;
  return (
    <ul
      className={cn(
        "text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-[13px] leading-5",
        className,
      )}
    >
      {facts.map((fact) => (
        <li
          key={isValidElement(fact) ? fact.key : String(fact)}
          className="flex min-w-0 items-center gap-1.5 wrap-anywhere [&_svg]:size-3.5"
        >
          {fact}
        </li>
      ))}
    </ul>
  );
}

export type RecordView = {
  href: string;
  label: string;
  current: boolean;
  count?: number;
  /** Marks a view holding unsaved edits. */
  dirty?: boolean;
};

function UnsavedDot() {
  const { t } = useLocale();
  return (
    <span className="bg-primary size-1.5 shrink-0 rounded-full">
      <span className="sr-only">{t("unsavedChanges")}</span>
    </span>
  );
}

/**
 * A record's sibling views as an underline row (40 px, hairline across the
 * canvas). Built here for T2 until the shared `UnderlineNav` lands; same
 * geometry, so swapping it is a rename.
 */
export function RecordViews({ label, items }: { label: string; items: readonly RecordView[] }) {
  const list = useRef<HTMLDivElement>(null);
  const currentHref = items.find((item) => item.current)?.href;
  // A scrolling row (narrow screens) must not hide the view a deep link opened.
  useEffect(() => {
    const row = list.current;
    if (!currentHref || !row || row.scrollWidth <= row.clientWidth) return;
    row
      .querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [currentHref]);
  return (
    <nav aria-label={label} className="border-b">
      <div
        ref={list}
        className="-mb-px flex h-10 items-stretch gap-5 overflow-x-auto overscroll-x-contain scrollbar-none [&::-webkit-scrollbar]:hidden"
      >
        {items.map(({ href, label: itemLabel, current, count = 0, dirty }) => (
          <Link
            key={href}
            href={href}
            scroll={false}
            aria-current={current ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1.5 border-b-2 text-sm whitespace-nowrap outline-none",
              "focus-visible:ring-ring rounded-t-sm focus-visible:ring-2",
              current
                ? "border-foreground text-foreground font-medium"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {itemLabel}
            {count > 0 && <CountChip>{count}</CountChip>}
            {dirty && <UnsavedDot />}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/**
 * T2 Record (docs/ui-standard.md §1): header, views, then a main column
 * (max 760) beside a sticky 300 px properties panel. Below `lg` the panel
 * goes on top, where `PropertyList` folds to three pairs.
 */
export function RecordLayout({
  header,
  views,
  aside,
  children,
}: {
  header: ReactNode;
  views?: ReactNode;
  /** The `PropertyList` panel; omit for records with nothing to list. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <PageLayout>
      <div className="space-y-3">
        {header}
        {views}
      </div>
      <div
        className={cn(
          "grid min-w-0 items-start gap-(--page-section-gap)",
          aside && "lg:grid-cols-[minmax(0,760px)_300px] lg:gap-10",
        )}
      >
        {aside && <aside className="min-w-0 lg:sticky lg:top-6 lg:order-last">{aside}</aside>}
        <div className={cn("min-w-0 space-y-(--page-section-gap)", !aside && "max-w-[760px]")}>
          {children}
        </div>
      </div>
    </PageLayout>
  );
}
