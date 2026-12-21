/** A steady strip that fills left to right over one turn of a rotating screen, locked to the wall clock. */
export function RotationProgress({
  slot,
  now,
  periodMs,
  className,
}: {
  slot: number;
  now: number;
  periodMs: number;
  className?: string;
}) {
  return (
    <div className={className ?? "h-[0.35em] shrink-0 bg-(--brand-ink)/10"} aria-hidden="true">
      <div
        key={slot}
        className="h-full bg-(--brand-red) motion-safe:animate-[tv-progress_linear_both]"
        style={{ animationDuration: `${periodMs}ms`, animationDelay: `-${now % periodMs}ms` }}
      />
    </div>
  );
}
