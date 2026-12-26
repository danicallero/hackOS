import { useLayoutEffect } from "react";

let arrived: (() => void) | null = null;
/** The page is frozen meanwhile; past this the next card just appears. */
const PATIENCE_MS = 1500;

/**
 * Moves from one auth card to the next with the browser's own view transition: `update` renders the
 * next card and `useCardArrival` in it starts the animation. Styles in styles/card-handover.css.
 */
/** The address typed in one card, for the next one; in memory only, never in the link. */
let typedEmail = "";
export const handedOverEmail = () => typedEmail;

export function handOverCard(update: () => void) {
  typedEmail =
    document.querySelector<HTMLInputElement>('[data-auth-card] input[name="email"]')?.value ?? "";
  if (
    typeof document.startViewTransition !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return update();
  const transition = document.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        arrived = resolve;
        setTimeout(resolve, PATIENCE_MS);
        update();
      }),
  );
  // Rejects when another transition or a hidden tab skips it; the update has run all the same.
  transition.ready.catch(() => {});
}

export function useCardArrival() {
  useLayoutEffect(() => {
    arrived?.();
    arrived = null;
  }, []);
}
