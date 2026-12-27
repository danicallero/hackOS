const STILL = "(prefers-reduced-motion: reduce)";

/** False in jsdom too, which has neither API. */
export const canMove = (element: Element) =>
  typeof element.animate === "function" && window.matchMedia?.(STILL)?.matches === false;

/** A token of `styles/theme.css`, for the Web Animations API, which reads no `var()`. */
export function motionToken(name: `--${"" | "tv-"}${"motion" | "ease"}-${string}`) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export const motionMs = (name: `--${"" | "tv-"}motion-${string}`) => {
  const value = motionToken(name);
  return Number.parseFloat(value) * (value.endsWith("ms") ? 1 : 1000);
};
