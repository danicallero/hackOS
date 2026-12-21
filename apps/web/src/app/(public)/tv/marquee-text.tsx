"use client";

import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** In the marquee's own em so it reads at the same characters per second at any TV scale (H41). */
const SPEED_EM_PER_S = 2.5;
const GAP_EM = 3;
const FADE_EM = 1;
const REST_SHARE = 0.25;

const REST = REST_SHARE * 100;
const MARQUEE_CSS = `
@property --tv-marquee-fade { syntax: "<length>"; inherits: false; initial-value: 0px; }
@keyframes tv-marquee-lap {
  0%, ${REST}% { transform: translateX(0); animation-timing-function: cubic-bezier(0.35, 0, 0.65, 1); }
  100% { transform: translateX(-50%); }
}
@keyframes tv-marquee-fade {
  0%, ${REST}% { --tv-marquee-fade: 0px; }
  ${REST + 4}%, 96% { --tv-marquee-fade: ${FADE_EM}em; }
  100% { --tv-marquee-fade: 0px; }
}
[data-tv-marquee="overflow"] {
  --tv-marquee-mask: linear-gradient(to right, transparent 0, #000 var(--tv-marquee-fade), #000 calc(100% - ${FADE_EM}em), transparent 100%);
  -webkit-mask-image: var(--tv-marquee-mask);
  mask-image: var(--tv-marquee-mask);
  animation: tv-marquee-fade var(--tv-marquee-cycle) linear var(--tv-marquee-delay) infinite both;
}
[data-tv-marquee="overflow"] > [data-tv-marquee-track] {
  animation: tv-marquee-lap var(--tv-marquee-cycle) linear var(--tv-marquee-delay) infinite both;
}
@media (prefers-reduced-motion: reduce) {
  [data-tv-marquee="overflow"] {
    white-space: normal; text-wrap: balance; overflow-wrap: anywhere;
    -webkit-mask-image: none; mask-image: none; animation: none;
  }
  [data-tv-marquee="overflow"] > [data-tv-marquee-track] { display: inline; white-space: normal; animation: none; }
  [data-tv-marquee-copy] { display: none; }
}
`;

/** Deterministic per text, so a name keeps its slot across re-renders instead of reshuffling. */
function phaseOf(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0) / 2 ** 32;
}

type Lap = { cycleS: number; delayS: number };

/** Kiosk-only alternative to an ellipsis (H41): nobody can hover or scroll to
 * read the rest. Overflowing text rests flush left, then takes one eased lap
 * leftward back to the same rest pose; each text keeps its own phase. */
export function MarqueeText({ text, className }: { text: string; className?: string }) {
  const containerRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [lap, setLap] = useState<Lap | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const label = textRef.current;
    if (!container || !label) return;

    const measure = () => {
      const fontPx = Number.parseFloat(getComputedStyle(container).fontSize) || 16;
      const textPx = label.getBoundingClientRect().width;
      if (textPx - container.clientWidth <= 1) {
        setLap(null);
        return;
      }
      const lapS = (textPx / fontPx + GAP_EM) / SPEED_EM_PER_S;
      const cycleS = Math.round((lapS / (1 - REST_SHARE)) * 100) / 100;
      // Negative: each text joins its own cycle already under way, so some are moving as soon as the screen appears.
      const delayS = -Math.round(phaseOf(text) * cycleS * 100) / 100;
      setLap((current) =>
        current?.cycleS === cycleS && current.delayS === delayS ? current : { cycleS, delayS },
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(label);
    return () => observer.disconnect();
  }, [text]);

  const style = lap
    ? ({
        "--tv-marquee-cycle": `${lap.cycleS}s`,
        "--tv-marquee-delay": `${lap.delayS}s`,
      } as CSSProperties)
    : undefined;
  const gap = (
    <span
      data-tv-marquee-copy
      aria-hidden="true"
      className="inline-block"
      style={{ width: `${GAP_EM}em` }}
    />
  );

  return (
    // Vertical clipping comes with overflow-hidden; the leading keeps descenders and accents whole.
    <span
      ref={containerRef}
      data-tv-marquee={lap ? "overflow" : "fit"}
      style={style}
      className={cn("block overflow-hidden leading-[1.35] whitespace-nowrap", className)}
    >
      <style href="tv-marquee" precedence="default">
        {MARQUEE_CSS}
      </style>
      <span data-tv-marquee-track className="inline-block whitespace-nowrap will-change-transform">
        <span ref={textRef}>{text}</span>
        {lap && (
          <>
            {gap}
            <span data-tv-marquee-copy aria-hidden="true">
              {text}
            </span>
            {gap}
          </>
        )}
      </span>
    </span>
  );
}
