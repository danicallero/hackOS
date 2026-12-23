"use client";

import { EmptyArt } from "@/components/common/empty-art";
import { Surface } from "@/components/ui/surface";

/** H14, H15: news about the applicant's own place. */
export function OutcomePanel({
  art = "party",
  title,
  description,
  children,
}: {
  art?: "party" | "gift" | "sad" | "goodbye" | "queue" | "clock" | "inbox";
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <Surface
      padding="spacious"
      role="status"
      data-enter=""
      className="flex max-w-(--page-width-form) items-center gap-4 bg-background max-sm:flex-col max-sm:text-center"
    >
      {/* The drawing rises over its own box. */}
      <div className="shrink-0 pt-4 sm:pt-2">
        <EmptyArt kind={art} />
      </div>
      <div className="min-w-0 flex-1 space-y-3 max-sm:w-full">
        <div className="space-y-1">
          <h2 className="type-section-title text-balance">{title}</h2>
          {description && (
            <p className="text-sm text-muted-foreground text-pretty whitespace-pre-line">
              {description}
            </p>
          )}
        </div>
        {children}
      </div>
    </Surface>
  );
}
