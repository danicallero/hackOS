import { useMemo } from "react";

/**
 * A strip that fills left to right over one turn of a rotating screen, locked
 * to the wall clock. The offset is taken once per turn: re-deriving it on every
 * clock tick restarts the animation and makes it stutter.
 */
export function RotationProgress({
  slot,
  periodMs,
  className,
}: {
  slot: number;
  periodMs: number;
  className?: string;
}) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `slot` marks the start of a new turn.
  const offset = useMemo(() => Date.now() % periodMs, [slot, periodMs]);
  return (
    <div className={className ?? "h-[0.35em] shrink-0 bg-(--brand-ink)/10"} aria-hidden="true">
      <div
        key={slot}
        className="h-full origin-left bg-(--brand-red) will-change-transform motion-safe:animate-[tv-fill_linear_both]"
        style={{ animationDuration: `${periodMs}ms`, animationDelay: `-${offset}ms` }}
      />
    </div>
  );
}
