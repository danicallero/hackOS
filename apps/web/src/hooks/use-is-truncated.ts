"use client";

import { type RefObject, useLayoutEffect, useState } from "react";

/** A tooltip repeating fully visible text is noise (docs/design/ui-standard.md §3, Table). */
export function useIsTruncated(ref: RefObject<HTMLElement | null>, text: string): boolean {
  const [truncated, setTruncated] = useState(false);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !text) return;
    const measure = () =>
      setTruncated(
        [root, ...root.querySelectorAll<HTMLElement>("*")].some(
          (element) => element.scrollWidth > element.clientWidth + 1,
        ),
      );
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [ref, text]);
  return truncated;
}
