"use client";

import { useEffect, useState } from "react";

const COLORS = ["var(--primary)", "var(--chart-2)", "var(--chart-3)", "var(--highlight)"];
const PIECES = 36;
const BURST_PIECES = 120;
const GOLDEN_ANGLE = 2.4;

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

/** Decorative, and absent under reduced motion. */
export function Confetti() {
  const reduced = usePrefersReducedMotion();
  if (reduced) return null;
  return (
    <div
      aria-hidden="true"
      data-testid="confetti"
      className="pointer-events-none fixed inset-0 z-overlay overflow-hidden"
    >
      {Array.from({ length: PIECES }, (_, index) => {
        const left = (index * 97) % 100;
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed decorative pieces.
            key={index}
            className="confetti-piece absolute top-0 block h-3 w-2 rounded-control"
            style={{
              left: `${left}%`,
              background: COLORS[index % COLORS.length],
              animationDelay: `${(index % 9) * 90}ms`,
              animationDuration: `${1800 + (index % 5) * 240}ms`,
              transform: `rotate(${index * 37}deg)`,
            }}
          />
        );
      })}
    </div>
  );
}

/** Bursts from the centre of its positioned parent. */
export function ConfettiBurst() {
  const reduced = usePrefersReducedMotion();
  if (reduced) return null;
  return (
    <div
      aria-hidden="true"
      data-testid="confetti-burst"
      className="pointer-events-none absolute top-1/2 left-[55%]"
    >
      {Array.from({ length: BURST_PIECES }, (_, index) => {
        const angle = index * GOLDEN_ANGLE;
        const reach = 0.35 + ((index * 61) % 100) / 150;
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed decorative pieces.
            key={index}
            className="confetti-burst-piece absolute block h-3 w-2 rounded-control"
            style={
              {
                "--burst-x": `${Math.cos(angle) * reach * 55}vw`,
                "--burst-y": `${Math.sin(angle) * reach * 50 - 8}vh`,
                "--burst-turn": `${(index % 2 ? 1 : -1) * (360 + ((index * 47) % 540))}deg`,
                background: COLORS[index % COLORS.length],
                animationDelay: `${300 + (index % 6) * 20}ms`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}
