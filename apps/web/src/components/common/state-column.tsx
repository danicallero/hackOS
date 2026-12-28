"use client";

import { EmptyArt, type EmptyArtKind } from "@/components/common/empty-art";
import { useFailureArt } from "@/hooks/use-failure-art";

/**
 * The one layout of a screen with nothing to show, inside the shell (`PageState`)
 * and outside it (`FullPageError`): art, title, one line, the way out (H55).
 */
export function StateColumn({
  art,
  artVariant,
  title,
  description,
  children,
}: {
  art: EmptyArtKind;
  artVariant?: number;
  title: string;
  description?: string;
  /** The buttons. */
  children: React.ReactNode;
}) {
  const kind = useFailureArt(art);
  return (
    <div
      data-page-state=""
      data-wide=""
      className="flex min-h-[min(36rem,70dvh)] w-full min-w-0 flex-1 flex-col items-center justify-center gap-8 px-4 py-10 text-center"
    >
      <EmptyArt kind={kind} variant={artVariant} />
      <div className="w-full min-w-0 space-y-3">
        <h1 className="text-balance wrap-break-word font-display text-2xl sm:text-4xl">{title}</h1>
        {description && (
          <p className="mx-auto max-w-sm text-muted-foreground text-sm text-pretty wrap-break-word">
            {description}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 empty:hidden">
        {children}
      </div>
    </div>
  );
}
