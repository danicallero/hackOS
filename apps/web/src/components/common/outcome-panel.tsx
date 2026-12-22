"use client";

import { EmptyArt } from "@/components/common/empty-art";
import { Surface } from "@/components/ui/surface";

/** H14, H15, H20: news about the person's own place or project. */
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
      role="status"
      data-enter=""
      className="flex max-w-(--page-width-form) items-center gap-4 bg-background pt-8 pb-6 sm:pt-8 sm:pb-6 max-sm:flex-col max-sm:text-center"
    >
      <EmptyArt kind={art} />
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
