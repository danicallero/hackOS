"use client";

import { useEffect } from "react";

// Radix content is portaled outside the trigger's subtree, so picking an option
// would otherwise count as a click outside.
const PORTAL_CONTENT_SELECTOR = '[data-slot$="-content"]';

/** H11. */
export function useClickOutside<T extends HTMLElement>(
  ref: React.RefObject<T | null>,
  onOutside: () => void,
  enabled = true,
) {
  useEffect(() => {
    if (!enabled) return;
    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (ref.current?.contains(target)) return;
      if (target instanceof Element && target.closest(PORTAL_CONTENT_SELECTOR)) return;
      onOutside();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [ref, onOutside, enabled]);
}
