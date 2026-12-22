/**
 * The "boiling line" of the empty-state drawings (docs/ui-standard.md §5, H55):
 * three frames of the same outline, redrawn with different jitter. One timer
 * drives every drawing on screen.
 */
export const FRAME_MS = 200;

/** Turbulence seed of the grain and displacement of the pen wobble, per frame. */
export const FRAMES = [
  { seed: "3", scale: "2.4" },
  { seed: "11", scale: "2.8" },
  { seed: "19", scale: "2.1" },
] as const;

const visible = new Set<Element>();
let frame = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let observer: IntersectionObserver | undefined;
let reducedMotion: MediaQueryList | undefined;

function paint(drawing: Element, index: number) {
  const { seed, scale } = FRAMES[index] ?? FRAMES[0];
  drawing.querySelector("feTurbulence[data-boil]")?.setAttribute("seed", seed);
  drawing.querySelector("feDisplacementMap[data-boil]")?.setAttribute("scale", scale);
}

function sync() {
  const still = reducedMotion?.matches ?? true;
  const run = !still && !document.hidden && visible.size > 0;
  if (run && timer === undefined) {
    timer = setInterval(() => {
      frame = (frame + 1) % FRAMES.length;
      for (const drawing of visible) paint(drawing, frame);
    }, FRAME_MS);
  } else if (!run && timer !== undefined) {
    clearInterval(timer);
    timer = undefined;
  }
  if (still) {
    frame = 0;
    for (const drawing of visible) paint(drawing, frame);
  }
}

/** Animates `drawing` while it is on screen; returns what stops it. */
export function boil(drawing: Element): () => void {
  // jsdom and server-like environments have neither API and keep the still frame.
  if (!window.matchMedia || !window.IntersectionObserver) return () => {};
  if (!observer) {
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      sync();
    });
    reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
  }
  observer.observe(drawing);
  return () => {
    observer?.unobserve(drawing);
    visible.delete(drawing);
    sync();
  };
}
