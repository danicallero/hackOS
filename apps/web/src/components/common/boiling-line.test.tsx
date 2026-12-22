import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A fresh module with fake observer and motion preference, and one drawing on screen. */
async function setup(reduced: boolean) {
  vi.resetModules();
  const motion = { matches: reduced, addEventListener: vi.fn() };
  vi.stubGlobal("matchMedia", () => motion);
  let report: (entries: { target: Element; isIntersecting: boolean }[]) => void = () => {};
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: typeof report) {
        report = callback;
      }
      observe() {}
      unobserve() {}
    },
  );
  const { boil, FRAME_MS } = await import("./boiling-line");
  const drawing = document.createElement("div");
  drawing.innerHTML = '<feTurbulence data-boil="" seed="3"></feTurbulence>';
  const stop = boil(drawing);
  const show = (isIntersecting: boolean) => report([{ target: drawing, isIntersecting }]);
  show(true);
  const seed = () => drawing.firstElementChild?.getAttribute("seed");
  return { seed, show, stop, next: () => vi.advanceTimersByTime(FRAME_MS) };
}

describe("boiling line (H55)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("cycles its frames on screen and stops offscreen", async () => {
    const { seed, show, stop, next } = await setup(false);
    const seen = [1, 2, 3].map(() => {
      next();
      return seed();
    });
    expect(seen).toEqual(["11", "19", "3"]);
    show(false);
    expect(vi.getTimerCount()).toBe(0);
    stop();
  });

  it("stays still under reduced motion", async () => {
    const { seed, next, stop } = await setup(true);
    next();
    expect(seed()).toBe("3");
    expect(vi.getTimerCount()).toBe(0);
    stop();
  });
});
