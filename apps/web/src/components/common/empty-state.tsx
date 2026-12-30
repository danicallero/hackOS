"use client";

import { createContext, useContext } from "react";
import { cn } from "@/lib/utils";
import { EmptyArt, type EmptyArtKind } from "./empty-art";

const InlineEmpties = createContext(false);

/** Set by titled sections and overlays, where a page-tall empty state would leave a hole. */
export function InlineEmptyScope({ children }: { children: React.ReactNode }) {
  return <InlineEmpties.Provider value={true}>{children}</InlineEmpties.Provider>;
}

/** docs/design/web.md § Empty, error and status; docs/design/ui-standard.md §3. */
export function EmptyState({
  title,
  description,
  action,
  className,
  inline,
  art,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  /** Sized for a section, column or panel; inferred inside `PageSection`, lanes and overlays. */
  inline?: boolean;
  art: EmptyArtKind;
}) {
  const scoped = useContext(InlineEmpties);
  const compact = inline ?? scoped;
  return (
    <div
      data-slot="empty-state"
      data-empty-art={art}
      className={cn(
        "flex w-full min-w-0 flex-col items-center justify-center gap-3 text-center",
        compact
          ? "px-4 py-6"
          : "min-h-[min(28rem,55vh)] px-6 py-10 max-md:min-h-[min(16rem,40vh)] max-md:py-6",
        className,
      )}
    >
      <EmptyArt kind={art} className={compact ? "h-28 w-40" : undefined} />
      <div className="w-full min-w-0 space-y-1">
        <p className="type-label text-balance wrap-break-word">{title}</p>
        {description && (
          <p className="text-muted-foreground mx-auto max-w-sm wrap-break-word whitespace-normal text-sm text-pretty">
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

/** For places too dense for a drawing: repeated lanes, pickers, a field, a chart's plot area. */
export function EmptyLine({ children, className }: { children: string; className?: string }) {
  return (
    <p className={cn("text-muted-foreground px-4 py-6 text-center text-sm text-pretty", className)}>
      {children}
    </p>
  );
}
