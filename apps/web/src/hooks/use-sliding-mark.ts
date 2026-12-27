"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";
import { canMove, motionMs, motionToken } from "@/lib/motion";

interface Place {
  element: Element;
  left: number;
  width: number;
}

/**
 * The mark of the current option slides from the one before. Each option draws its own mark on
 * `pseudo`, so the choice is already made while it moves.
 */
export function useSlidingMark(
  row: RefObject<HTMLElement | null>,
  current: string,
  pseudo: "::before" | "::after",
) {
  const last = useRef<Place | null>(null);
  useLayoutEffect(() => {
    const element = row.current?.querySelector<HTMLElement>(current);
    if (!element) {
      last.current = null;
      return;
    }
    const before = last.current;
    const { offsetLeft: left, offsetWidth: width } = element;
    last.current = { element, left, width };
    if (!before || before.element === element || !width || !canMove(element)) return;
    element.animate(
      [
        {
          transformOrigin: "left",
          transform: `translateX(${before.left - left}px) scaleX(${before.width / width})`,
        },
        { transformOrigin: "left", transform: "none" },
      ],
      {
        duration: motionMs("--motion-base"),
        easing: motionToken("--ease-move"),
        pseudoElement: pseudo,
      },
    );
  });
}
