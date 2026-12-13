export const DAY_MINUTES = 24 * 60;

/** Dragging snaps to this many minutes. */
export const SNAP_MINUTES = 30;
/** The snapped minute of the day under a pointer, clamped to the track. */
export function minuteAt(clientX: number, left: number, width: number): number {
  if (width <= 0) return 0;
  const ratio = Math.min(1, Math.max(0, (clientX - left) / width));
  return Math.round((ratio * DAY_MINUTES) / SNAP_MINUTES) * SNAP_MINUTES;
}

export type DragMode = "create" | "move" | "start" | "end";
export interface Span {
  start: number;
  end: number;
}
/** The stretch after a drag, in minutes from the first day's midnight, kept between `lo` and `hi`. */
export function dragged(
  mode: Exclude<DragMode, "create">,
  span: Span,
  delta: number,
  lo: number,
  hi: number,
): Span {
  const shortest = Math.min(SNAP_MINUTES, span.end - span.start);
  if (mode === "move") {
    const moved = Math.min(Math.max(delta, lo - span.start), hi - span.end);
    return { start: span.start + moved, end: span.end + moved };
  }
  if (mode === "start") {
    return {
      start: Math.min(Math.max(span.start + delta, lo), span.end - shortest),
      end: span.end,
    };
  }
  return {
    start: span.start,
    end: Math.min(Math.max(span.end + delta, span.start + shortest), hi),
  };
}

/** A stretch split into the day lines it crosses. */
export function piecesOf(span: Span, rows: number) {
  const pieces: { row: number; start: number; end: number; fromPrev: boolean; toNext: boolean }[] =
    [];
  for (let row = Math.max(0, Math.floor(span.start / DAY_MINUTES)); row < rows; row++) {
    const lineStart = row * DAY_MINUTES;
    if (lineStart >= span.end) break;
    pieces.push({
      row,
      start: Math.max(span.start, lineStart) - lineStart,
      end: Math.min(span.end, lineStart + DAY_MINUTES) - lineStart,
      fromPrev: span.start < lineStart,
      toNext: span.end > lineStart + DAY_MINUTES,
    });
  }
  return pieces;
}
