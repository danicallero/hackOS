"use client";

import { InStickyTopContext, useStickyTop } from "@/components/common/sticky-top";
import { heroGradient } from "@/lib/company";
import { cn } from "@/lib/utils";
import { type Ambient, AmbientBackdrop } from "./ambient-backdrop";

export interface HeroBackdropProps {
  color?: string | null;
  /** H18, H44, H48 */
  ambient?: Ambient;
}

const MIX = "[--hero-mix:60%] dark:[--hero-mix:40%]";

/** Two siblings, so the header can stay while the page scrolls. What follows needs `relative z-raised`. */
export function HeroBackdrop({
  color,
  ambient,
  className,
  stays,
  children,
}: HeroBackdropProps & {
  className?: string;
  /** `false` for a header that also holds the record's own data: kept on screen it would cover the page. */
  stays?: boolean;
  children: React.ReactNode;
}) {
  const sticky = useStickyTop<HTMLDivElement>({ stays });
  return (
    <>
      <div
        data-hero-bleed=""
        // A record header is short: the image fades out well below it, behind the content.
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-[calc(var(--sticky-top-height,6rem)+12.5rem)]",
          MIX,
        )}
      >
        {ambient?.urls.length ? (
          <AmbientBackdrop {...ambient} />
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[28rem]"
            style={{ backgroundImage: heroGradient(color) }}
          />
        )}
      </div>
      <div {...sticky} data-hero-content="" className={cn("relative", MIX, className)}>
        <InStickyTopContext value={true}>{children}</InStickyTopContext>
      </div>
    </>
  );
}
