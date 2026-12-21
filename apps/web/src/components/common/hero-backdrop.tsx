import { heroGradient } from "@/lib/company";
import { cn } from "@/lib/utils";
import { type Ambient, AmbientBackdrop } from "./ambient-backdrop";

export interface HeroBackdropProps {
  /** Washes the hero when there is no image; blue when unset. */
  color?: string | null;
  /** The record's own image (project photo, person photo, company logo), blurred (H18, H44, H48). */
  ambient?: Ambient;
}

/**
 * The tinted top of a record page: edge to edge, from the top of the window,
 * behind the sidebar. Siblings after it need `relative z-raised`.
 */
export function HeroBackdrop({
  color,
  ambient,
  className,
  children,
}: HeroBackdropProps & { className?: string; children: React.ReactNode }) {
  return (
    <div data-hero-bleed="" className="relative [--hero-mix:60%] dark:[--hero-mix:40%]">
      {ambient?.urls.length ? (
        // A record header is short: the image fades out well below it, behind the content.
        <div className="pointer-events-none absolute inset-x-0 top-0 -bottom-44">
          <AmbientBackdrop {...ambient} />
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[28rem]"
          style={{ backgroundImage: heroGradient(color) }}
        />
      )}
      <div data-hero-content="" className={cn("relative", className)}>
        {children}
      </div>
    </div>
  );
}
