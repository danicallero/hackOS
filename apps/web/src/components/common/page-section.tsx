"use client";

import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import Link from "next/link";
import { Children, isValidElement, type ReactNode, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CountChip } from "@/components/common/count-chip";
import { InlineEmptyScope } from "@/components/common/empty-state";
import { RowStatus } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { CompactLabels } from "@/components/ui/tooltip";
import { useClosingGap } from "@/hooks/use-closing-gap";
import { useCompactActions } from "@/hooks/use-compact-actions";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const ROW_CLASS = { regular: "min-h-12 py-2.5", compact: "min-h-10 py-1" } as const;
export const SECTION_TITLE_ROW = "flex min-h-control items-center";

/** The settings index only shows which entry is open from `lg`. */
const NAMED_BY = { view: "sr-only", lead: "sr-only", index: "lg:sr-only" } as const;

/** docs/design/mobile.md, content pages: never a card. */
export function PageSection({
  title,
  namedBy,
  count,
  action,
  anchor,
  prominent = false,
  children,
}: {
  title: string;
  /** The open view, the lead above or the settings entry has this same name, so the title is only read aloud. */
  namedBy?: keyof typeof NAMED_BY;
  /** Items the section lists. Zero shows nothing: its empty state already says it. */
  count?: number;
  action?: ReactNode;
  /** Anchor for links into the page. */
  anchor?: string;
  prominent?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const actionRow = useCompactActions<HTMLDivElement>({ everywhere: true });
  const hidden = namedBy && NAMED_BY[namedBy];
  const name = (
    <h2 id={id} className={cn(prominent ? "type-section-title" : "type-subheading", hidden)}>
      {title}
    </h2>
  );
  const heading = count ? (
    <div className="heading-pair">
      {name}
      <CountChip>{count}</CountChip>
    </div>
  ) : (
    name
  );
  return (
    <section
      id={anchor}
      tabIndex={anchor ? -1 : undefined}
      aria-labelledby={id}
      data-page-section=""
      className="min-w-0 scroll-mt-6 space-y-1 outline-none"
    >
      {action || prominent ? (
        // The height sits inside the rule, so headings with and without an action keep hairlines
        // level across columns.
        <div
          className={cn(
            // Rows already pad their text.
            prominent && "mb-2 border-b pb-2 has-[+[data-slot=row-list]]:mb-0",
            !action && !count && hidden,
          )}
        >
          <div
            ref={actionRow}
            className="flex min-h-control items-center justify-between gap-x-3 gap-y-2 data-stacked:flex-wrap"
          >
            {heading}
            {action && (
              <div
                data-slot="action-group"
                className="ml-auto flex max-w-full shrink-0 items-center gap-1"
              >
                <CompactLabels value={true}>{action}</CompactLabels>
              </div>
            )}
          </div>
        </div>
      ) : (
        heading
      )}
      <InlineEmptyScope>{children}</InlineEmptyScope>
    </section>
  );
}

export function RowList({ children }: { children: ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  useClosingGap(list);
  return (
    <ul ref={list} data-slot="row-list" className="divide-y divide-border">
      {Children.toArray(children).map((child, index) => (
        <li key={isValidElement(child) ? child.key : index} className="min-w-0">
          {child}
        </li>
      ))}
    </ul>
  );
}

export function PageRow({
  href,
  leading,
  title,
  subtitle,
  live = false,
  compact = false,
  status,
  trailing,
  actions,
}: {
  href: string | null;
  leading?: ReactNode;
  title: string;
  subtitle?: string | null;
  live?: boolean;
  compact?: boolean;
  /** A `StatusBadge`, in its own left-aligned column; under the name on a phone beside `actions`. */
  status?: ReactNode;
  trailing?: ReactNode;
  /** Controls: they sit outside the link, where `trailing` cannot hold one. */
  actions?: ReactNode;
}) {
  const className = cn(
    "group flex min-w-0 flex-1 items-center gap-3",
    // A long button goes under the name before it breaks its words.
    actions && "basis-40",
    compact ? ROW_CLASS.compact : ROW_CLASS.regular,
  );
  const content = (
    <>
      {leading}
      <span
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3",
          // A phone has no room for the name, the status column and the controls side by side.
          actions && "max-sm:flex-col max-sm:items-stretch max-sm:gap-0",
        )}
      >
        <span className="min-w-0 flex-1">
          <span className={cn("block wrap-anywhere", compact ? "text-sm" : "type-row-title")}>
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
        {status && (
          <RowStatus className={cn("text-sm", actions && "max-sm:w-full")}>{status}</RowStatus>
        )}
      </span>
      {trailing && <span className="shrink-0 text-sm text-muted-foreground">{trailing}</span>}
      {href ? (
        <CaretRightIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        />
      ) : (
        // The status column stays level with the rows that open something.
        status && <span aria-hidden="true" className="size-4 shrink-0" />
      )}
    </>
  );
  return (
    <div className="list-row flex min-w-0 flex-wrap items-center gap-x-3">
      {href ? (
        <Link href={href} className={cn("row-target", className)}>
          {content}
        </Link>
      ) : (
        <div className={className}>{content}</div>
      )}
      {actions && (
        <div className={cn("ms-auto flex shrink-0 items-center gap-1", !compact && "py-1.5")}>
          {actions}
        </div>
      )}
    </div>
  );
}

const SHOWN = 3;

/** The first rows, and a button for the rest. */
export function LimitedList({ children }: { children: ReactNode }) {
  const { t } = useLocale();
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const rows = Children.toArray(children);

  // R004: the toggle stays where the reader pressed it.
  function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    const top = button.getBoundingClientRect().top;
    flushSync(() => setExpanded((value) => !value));
    if (button.isConnected) window.scrollBy({ top: button.getBoundingClientRect().top - top });
  }

  return (
    <>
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
    </>
  );
}

export function LimitedSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <PageSection title={title}>
      <LimitedList>{children}</LimitedList>
    </PageSection>
  );
}
