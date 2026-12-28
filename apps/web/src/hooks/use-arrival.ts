"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";
import { animate } from "@/lib/motion";

/** Raises a name into place when it becomes another one's, never when the page opens. */
export function useArrival(ref: RefObject<HTMLElement | null>, id: string | number) {
  const shown = useRef(id);
  useLayoutEffect(() => {
    if (shown.current === id) return;
    shown.current = id;
    if (ref.current)
      animate(ref.current, [{ opacity: 0, transform: "translateY(0.75rem)" }, {}], {
        time: "--motion-slow",
        curve: "--ease-move",
      });
  }, [id, ref]);
}
