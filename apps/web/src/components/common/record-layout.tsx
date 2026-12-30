"use client";

import { Children, isValidElement, type ReactNode } from "react";
import { PageLayout } from "@/components/common/page-layout";
import { type Beside, SideColumn } from "@/components/common/property-list";
import { InStickyTopContext, useStickyTop } from "@/components/common/sticky-top";
import { cn } from "@/lib/utils";
import { HeroBackdrop, type HeroBackdropProps } from "./hero-backdrop";

/** docs/design/README.md § Shared rules: a figure beside its label, not a sentence. Zero shows nothing. */
export function CountFacts({ items }: { items: Array<{ label: string; count: number }> }) {
  return (
    <KeyFacts>
      {items
        .filter((item) => item.count > 0)
        .map((item) => (
          <span key={item.label} className="flex items-center gap-2">
            {item.label}
            <span className="font-semibold tabular-nums">{item.count}</span>
          </span>
        ))}
    </KeyFacts>
  );
}

/** docs/design/ui-standard.md §1, T2: never separated by a "·". */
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

function PlainTop({ children }: { children: ReactNode }) {
  return (
    <div {...useStickyTop<HTMLDivElement>()} className="space-y-3">
      <InStickyTopContext value={true}>{children}</InStickyTopContext>
    </div>
  );
}

/** docs/design/ui-standard.md §1, T2 */
export function RecordLayout({
  header,
  views,
  aside,
  children,
  wide = false,
  centered = false,
  backdrop,
  beside = "section",
}: {
  header: ReactNode;
  views?: ReactNode;
  /** Omit for records with nothing to list. */
  aside?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  /** One narrow column on the axis of a centred header, as in a person's profile. */
  centered?: boolean;
  backdrop?: HeroBackdropProps;
  /** What the main column opens with, so the side column's rule meets its line. */
  beside?: Beside;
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
        <PlainTop>{top}</PlainTop>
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
          {/* Levels the first 32px property row with the main column's first line, a 36px control or
            heading (docs/design/web.md, side-by-side columns). */}
          {aside && (
            <aside className="min-w-0 lg:sticky lg:top-[calc(var(--sticky-top-offset)+1.5rem)] lg:order-last lg:mt-0.5 lg:has-data-panel-heading:mt-0">
              <SideColumn value={beside}>{aside}</SideColumn>
            </aside>
          )}
          <div
            className={cn(
              "min-w-0 space-y-(--page-section-gap)",
              centered
                ? "mx-auto w-full max-w-xl"
                : !aside && !wide && "max-w-(--page-width-record)",
            )}
          >
            {children}
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
