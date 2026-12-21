"use client";

import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import Link from "next/link";
import { Children, type ReactNode, useId, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Row heights shared with the loading placeholders (`SkeletonRows`). */
export const ROW_CLASS = { regular: "min-h-12 py-2.5", compact: "min-h-10 py-1" } as const;
/** The heading line's height shared with `SkeletonSection`. */
export const SECTION_TITLE_ROW = "flex min-h-control items-center";

/**
 * The building blocks of person, company and activity pages (`docs/design-mobile.md`,
 * content pages): one grey heading, one hairline list and one row, never a card.
 */
export function PageSection({
  title,
  action,
  anchor,
  prominent = false,
  children,
}: {
  title: string;
  /** Held at the heading's end. */
  action?: ReactNode;
  /** Lets a link into the page land on this section. */
  anchor?: string;
  /** A full-size ruled heading, for a page made of several unlike sections. */
  prominent?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const heading = (
    <h2
      id={id}
      className={prominent ? "type-section-title" : "type-meta font-medium text-muted-foreground"}
    >
      {title}
    </h2>
  );
  return (
    <section
      id={anchor}
      tabIndex={anchor ? -1 : undefined}
      aria-labelledby={id}
      data-enter=""
      className="min-w-0 scroll-mt-6 space-y-1 outline-none"
    >
      {action || prominent ? (
        // The height sits inside the rule, so headings with and without an
        // action keep their hairlines level across side-by-side columns.
        <div className={cn(prominent && "mb-2 border-b pb-2")}>
          <div className="flex min-h-control flex-wrap items-center justify-between gap-x-3 gap-y-2">
            {heading}
            {action && <div className="flex max-w-full items-center gap-1">{action}</div>}
          </div>
        </div>
      ) : (
        heading
      )}
      {children}
    </section>
  );
}

export function RowList({ children }: { children: ReactNode }) {
  return (
    <ul className="divide-y divide-border/60">
      {Children.toArray(children).map((child, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: toArray already keys the rows inside
        <li key={index} className="min-w-0">
          {child}
        </li>
      ))}
    </ul>
  );
}

/** A picture when there is one, a title, a line under it, and a chevron when it opens something. */
export function PageRow({
  href,
  leading,
  title,
  subtitle,
  live = false,
  compact = false,
  trailing,
  prominent = false,
}: {
  href: string | null;
  leading?: ReactNode;
  title: string;
  subtitle?: string | null;
  /** The subtitle describes something happening now. */
  live?: boolean;
  /** A line belonging to the row above it. */
  compact?: boolean;
  /** A short fact held at the row's end. */
  trailing?: ReactNode;
  /** The row heads a record shown at length, so its title leads at section size. */
  prominent?: boolean;
}) {
  const className = cn(
    "group flex min-w-0 items-center gap-3",
    compact ? ROW_CLASS.compact : ROW_CLASS.regular,
  );
  const content = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block wrap-anywhere",
            compact ? "text-sm" : prominent ? "type-section-title" : "font-medium",
          )}
        >
          {title}
        </span>
        {subtitle && (
          <span
            className={cn(
              "line-clamp-2 text-sm wrap-anywhere",
              live ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {subtitle}
          </span>
        )}
      </span>
      {trailing && <span className="shrink-0 text-sm text-muted-foreground">{trailing}</span>}
      {href && (
        <CaretRightIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        />
      )}
    </>
  );
  return href ? (
    <Link href={href} className={cn("row-link", className)}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

const SHOWN = 3;

/** A section showing three rows; the rest unfold in place. */
export function LimitedSection({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useLocale();
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const rows = Children.toArray(children);

  // R004: folding a long list keeps its toggle where the reader pressed it.
  function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    const top = button.getBoundingClientRect().top;
    flushSync(() => setExpanded((value) => !value));
    if (button.isConnected) window.scrollBy({ top: button.getBoundingClientRect().top - top });
  }

  return (
    <PageSection title={title}>
      <div id={listId}>
        <RowList>{expanded ? rows : rows.slice(0, SHOWN)}</RowList>
      </div>
      {rows.length > SHOWN && (
        <Button
          type="button"
          variant="link"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={toggle}
        >
          {t(expanded ? "showLess" : "listSeeAll")}
        </Button>
      )}
    </PageSection>
  );
}
