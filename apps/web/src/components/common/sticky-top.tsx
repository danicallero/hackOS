"use client";

import { createContext, type RefObject, useContext, useLayoutEffect, useRef } from "react";

/** Set inside a bar that already stays, so what it holds does not stay on its own. */
export const InStickyTopContext = createContext(false);

/** `top` of `[data-sticky-top]` in `styles/surfaces.css`, and the pixel that tells it has moved. */
const STUCK_AT = 13;

/**
 * H55: the title, actions and views stay on screen while the page scrolls under them. Spread the
 * result on the element that holds them, a direct child of what scrolls. `styles/surfaces.css` says
 * where it applies and gives `--sticky-top-offset` to whatever else sticks to the top.
 */
export function useStickyTop<T extends HTMLElement>({
  stays = true,
}: {
  stays?: boolean;
} = {}): {
  ref: RefObject<T | null>;
  "data-sticky-top": "" | undefined;
} {
  const nested = useContext(InStickyTopContext);
  const sticks = stays && !nested;
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const bar = ref.current;
    if (nested || !bar?.closest("[data-app-main]")) return;
    const { style } = document.documentElement;
    const publish = () => style.setProperty("--sticky-top-height", `${bar.offsetHeight}px`);
    publish();
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
    sizes?.observe(bar);
    const position =
      !sticks || typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            ([entry]) =>
              bar.toggleAttribute(
                "data-stuck",
                entry.intersectionRatio < 1 && entry.boundingClientRect.top < STUCK_AT,
              ),
            { rootMargin: `-${STUCK_AT}px 0px 0px 0px`, threshold: 1 },
          );
    position?.observe(bar);
    return () => {
      sizes?.disconnect();
      position?.disconnect();
      style.removeProperty("--sticky-top-height");
    };
  }, [nested, sticks]);

  return { ref, "data-sticky-top": sticks ? "" : undefined };
}
