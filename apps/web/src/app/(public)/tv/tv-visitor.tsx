"use client";

import { useEffect, useRef } from "react";
import { Emilia } from "@/components/common/emilia";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";
import { playVisit, VISIT_EVERY_S } from "./tv-visit-motion";

/**
 * H41: now and then the mascot bounces in, a sofa turns up and she watches the TV mark until the sofa tips over. Timed off
 * the wall clock, so a header remounted by a view change resumes the visit and all screens agree.
 */
/** Drawn twice: the backrest goes behind her and the cushions and arms in front. */
function Sofa({ children }: { children: React.ReactNode }) {
  return (
    <div data-visit="sofa" className="absolute bottom-[0.5em] left-0 h-[3.6em] w-[6em] opacity-0">
      {/* Plain strokes: the drawings' rough pen blurs shapes this flat. */}
      <svg
        viewBox="0 0 120 72"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-full text-(--brand-cream)"
        aria-hidden="true"
      >
        {children}
      </svg>
    </div>
  );
}

export function TvVisitor() {
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!stage.current) return;
    const delayMs = -(Date.now() % (VISIT_EVERY_S * 1000));
    return playVisit(stage.current, delayMs);
  }, []);

  if (!BRAND_ARTWORK) return null;
  return (
    <div aria-hidden="true" className="tv-visit @container min-w-0 flex-1 self-stretch">
      <div
        ref={stage}
        className="relative hidden h-full overflow-hidden @min-[9em]:block motion-reduce:hidden!"
      >
        {/* Pivots on the sofa's back foot, so she and the sofa go over together. */}
        <div data-visit="tip" className="absolute inset-0 origin-[5.6em_calc(100%-0.5em)]">
          <Sofa>
            <path d="M20 52V24q0-12 14-12h52q14 0 14 12v28z M60 13v32" fill="var(--brand-red)" />
          </Sofa>
          <div data-visit="walk" className="absolute bottom-[0.5em] left-full h-[4.6em] w-[3.4em]">
            <div data-visit="jump" className="origin-bottom">
              <div data-visit="bob" className="origin-bottom">
                <Emilia eyes="open" className="h-[4.6em] w-full text-(--brand-cream)" />
              </div>
            </div>
          </div>
          <Sofa>
            <path d="M22 46q0-4 6-4h64q6 0 6 4v16H22z" fill="var(--brand-red)" />
            <path d="M60 43v11M23 54h74M14 62v8M106 62v8" />
            <path
              d="M6 40q0-9 10-9t10 9v22H10q-4 0-4-4z M94 40q0-9 10-9t10 9v18q0 4-4 4H94z"
              fill="var(--brand-red)"
            />
          </Sofa>
        </div>
      </div>
    </div>
  );
}
