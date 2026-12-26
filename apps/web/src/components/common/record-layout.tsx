"use client";

import { Children, isValidElement, type ReactNode } from "react";
import { CountChip } from "@/components/common/count-chip";
import { PageLayout } from "@/components/common/page-layout";
import { cn } from "@/lib/utils";
import { HeroBackdrop, type HeroBackdropProps } from "./hero-backdrop";

/** DESIGN §10.7: a count is a chip, not a sentence. */
export function CountFacts({ items }: { items: Array<{ label: string; count: number }> }) {
  return (
    <KeyFacts>
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-2">
          {item.label}
          <CountChip>{item.count}</CountChip>
        </span>
      ))}
    </KeyFacts>
  );
}

/** docs/ui-standard.md §1, T2: never separated by a "·". */
export function KeyFacts({ children, className }: { children: ReactNode; className?: string }) {
  const facts = Children.toArray(children).filter((fact) => fact !== "");
  if (facts.length === 0) return null;
  return (
    <ul className={cn("flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 type-meta", className)}>
      {facts.map((fact) => (
        <li
          key={isValidElement(fact) ? fact.key : String(fact)}
          className="flex min-w-0 items-center gap-(--space-related) wrap-anywhere [&_svg]:size-3.5"
        >
          {fact}
        </li>
      ))}
    </ul>
  );
}

/** docs/ui-standard.md §1, T2 */
export function RecordLayout({
  header,
  views,
  aside,
  children,
  wide = false,
  startsWithText = false,
  backdrop,
}: {
  header: ReactNode;
  views?: ReactNode;
  /** Omit for records with nothing to list. */
  aside?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  /** The main column opens with plain text instead of a control or a section heading. */
  startsWithText?: boolean;
  backdrop?: HeroBackdropProps;
}) {
  const top = (
    <>
      {header}
      {views}
    </>
  );
  return (
    <PageLayout width={wide ? "workspace" : "content"}>
      {backdrop ? (
        <HeroBackdrop {...backdrop} className="space-y-3">
          {top}
        </HeroBackdrop>
      ) : (
        <div className="space-y-3">{top}</div>
      )}
      {/* Named only where the columns leave free space on the right for a row's actions. */}
      <div className={cn("relative z-raised min-w-0", aside && !wide && "@container/record")}>
        <div
          className={cn(
            "grid min-w-0 items-start gap-x-(--column-gap) gap-y-(--page-section-gap)",
            aside &&
              (wide
                ? "lg:grid-cols-[minmax(0,1fr)_360px]"
                : "lg:grid-cols-[minmax(0,760px)_360px]"),
          )}
        >
          {/* Levels the first 32px property row with the main column's first line: a 36px control or
            heading, or bare text (docs/design-web.md, side-by-side columns). */}
          {aside && (
            <aside
              className={cn(
                "min-w-0 lg:sticky lg:top-6 lg:order-last lg:has-data-panel-heading:mt-0",
                startsWithText ? "lg:-mt-1.5" : "lg:mt-0.5",
              )}
            >
              {aside}
            </aside>
          )}
          <div
            className={cn(
              "min-w-0 space-y-(--page-section-gap)",
              !aside && !wide && "max-w-(--page-width-record)",
            )}
          >
            {children}
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
