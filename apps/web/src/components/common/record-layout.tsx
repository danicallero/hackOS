"use client";

import { Children, isValidElement, type ReactNode } from "react";
import { PageLayout } from "@/components/common/page-layout";
import { cn } from "@/lib/utils";
import { HeroBackdrop, type HeroBackdropProps } from "./hero-backdrop";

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
        "text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-meta leading-5",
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

/**
 * T2 Record (docs/ui-standard.md §1): header, views, then a main column
 * (max 760) beside a sticky 360 px properties panel. Below `lg` the panel
 * goes on top, where `PropertyList` folds to three pairs.
 */
export function RecordLayout({
  header,
  views,
  aside,
  children,
  wide = false,
  backdrop,
}: {
  header: ReactNode;
  views?: ReactNode;
  /** The `PropertyList` panel; omit for records with nothing to list. */
  aside?: ReactNode;
  children: ReactNode;
  /** A workspace record whose main column takes the whole width. */
  wide?: boolean;
  /** Tints the top of person, company and project pages. */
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
      <div
        className={cn(
          "relative z-raised grid min-w-0 items-start gap-(--page-section-gap)",
          aside &&
            (wide
              ? "lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10"
              : "lg:grid-cols-[minmax(0,760px)_360px] lg:gap-10"),
        )}
      >
        {/* A property row pads its text 6 px; pulling the panel up levels its first row with the main column's first line (docs/DESIGN.md, side-by-side columns). */}
        {aside && (
          <aside className="min-w-0 lg:sticky lg:top-6 lg:order-last lg:-mt-1.5">{aside}</aside>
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
    </PageLayout>
  );
}
