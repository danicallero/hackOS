const STILL = "(prefers-reduced-motion: reduce)";

type Motion = "instant" | "fast" | "base" | "slow" | "travel" | "mark";
type VenueMotion = "update" | "move" | "enter" | "mark";
export type MotionTime = `--motion-${Motion}` | `--tv-motion-${VenueMotion}`;
export type MotionCurve =
  | "--ease-fade"
  | "--ease-move"
  | "--tv-ease-out"
  | "--tv-ease-in-out"
  /** For frames that already say where it is at each moment. */
  | "linear";

/** False in jsdom too, which has neither API. */
const canMove = (element: Element) =>
  typeof element.animate === "function" && window.matchMedia?.(STILL)?.matches === false;

const tokenValue = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** A curve of `styles/theme.css`, for the APIs that read no `var()`. */
export const motionCurve = (name: MotionCurve) => (name === "linear" ? name : tokenValue(name));

/** Zero where there are no styles, as in jsdom. */
export const motionMs = (name: MotionTime) => {
  const value = tokenValue(name);
  return (Number.parseFloat(value) || 0) * (value.endsWith("ms") ? 1 : 1000);
};

/**
 * H4, H29, H55: the one way to move something from code (docs/design/ui-standard.md §5). With reduced
 * motion nothing moves, so what the frames end in must already be true without them.
 */
export function animate(
  element: Element,
  frames: Keyframe[],
  { time, curve, pseudo }: { time: MotionTime; curve: MotionCurve; pseudo?: `::${string}` },
) {
  if (!canMove(element)) return;
  return element.animate(frames, {
    duration: motionMs(time),
    easing: motionCurve(curve),
    pseudoElement: pseudo,
  });
}

/** Tints something for a moment, for whoever was looking elsewhere. Only colour, so it always plays. */
export function mark(element: Element) {
  element.animate?.([{ backgroundColor: "var(--row-pressed)" }, {}], motionMs("--motion-mark"));
}

/** H41: a scripted scene that repeats for as long as a venue screen is on; a negative delay joins it part way. */
export function loop(
  element: Element,
  frames: Keyframe[],
  { periodMs, delayMs }: { periodMs: number; delayMs: number },
) {
  if (!canMove(element)) return;
  return element.animate(frames, {
    duration: periodMs,
    delay: delayMs,
    iterations: Number.POSITIVE_INFINITY,
  });
}
