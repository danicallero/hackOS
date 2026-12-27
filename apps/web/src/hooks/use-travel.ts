"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";
import { canMove, motionMs, motionToken } from "@/lib/motion";

interface Place {
  left: number;
  top: number;
}

const MARK_MS = 2500;

/** Where it rests, without whatever is moving it now. */
function placeOf(element: HTMLElement, origin: Place): Place & { moved: DOMMatrix } {
  const box = element.getBoundingClientRect();
  const { transform } = getComputedStyle(element);
  const moved = new DOMMatrix(transform === "none" ? "" : transform);
  return { left: box.left - origin.left - moved.m41, top: box.top - origin.top - moved.m42, moved };
}

/**
 * Everything with `data-travels` inside `root` goes from its old place to the new one when `order`
 * changes, also from one list to another. The one that went furthest stays marked for a moment, for
 * whoever was looking elsewhere. `settled` names what the person has just put there by hand.
 */
export function useTravel(
  root: RefObject<HTMLElement | null>,
  order: string,
  settled?: RefObject<string | null>,
) {
  const last = useRef<{ order: string; places: Map<string, Place> } | null>(null);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element || typeof DOMMatrix === "undefined") return;
    const frame = element.getBoundingClientRect();
    const origin = {
      left: frame.left - element.scrollLeft,
      top: frame.top - element.scrollTop,
    };
    const before = last.current;
    const places = new Map<string, Place>();
    const trips: { traveller: HTMLElement; x: number; y: number }[] = [];
    for (const traveller of element.querySelectorAll<HTMLElement>("[data-travels]")) {
      const key = traveller.dataset.travels ?? "";
      const { moved, ...place } = placeOf(traveller, origin);
      places.set(key, place);
      const old = before?.places.get(key);
      if (!old || before?.order === order || settled?.current === key) continue;
      const x = old.left - place.left + moved.m41;
      const y = old.top - place.top + moved.m42;
      if (Math.abs(x) >= 1 || Math.abs(y) >= 1) trips.push({ traveller, x, y });
    }
    last.current = { order, places };
    if (settled && before?.order !== order) settled.current = null;
    if (trips.length === 0) return;
    const [furthest] = [...trips].sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y));
    for (const { traveller, x, y } of trips) {
      const leads = traveller === furthest.traveller;
      if (canMove(traveller))
        traveller.animate(
          [
            { transform: `translate(${x}px, ${y}px)`, zIndex: leads ? 1 : 0 },
            { transform: "none", zIndex: leads ? 1 : 0 },
          ],
          { duration: motionMs("--motion-travel"), easing: motionToken("--ease-move") },
        );
      if (leads) traveller.animate?.([{ backgroundColor: "var(--row-pressed)" }, {}], MARK_MS);
    }
  });
}
