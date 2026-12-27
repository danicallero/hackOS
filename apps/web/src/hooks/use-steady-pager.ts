"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";

const shownBefore = (element: Element) => {
  let previous = element.previousElementSibling;
  while (previous && previous.getClientRects().length === 0)
    previous = previous.previousElementSibling;
  return previous as HTMLElement | null;
};

/**
 * Pages differ in height, so the pager keeps the room of the tallest one seen: its buttons stay
 * under the pointer for the next press. A new page opens at its first row.
 */
export function useSteadyPager(
  pager: RefObject<HTMLElement | null>,
  { start, list, settled }: { start: number; list: string; settled: boolean },
) {
  const tallest = useRef({ list, width: 0, height: 0 });
  const shownStart = useRef(start);

  useLayoutEffect(() => {
    const nav = pager.current;
    const parent = nav?.parentElement;
    if (!nav || !parent || !settled) return;
    let held: HTMLElement | null = null;
    const release = () => held?.style.removeProperty("margin-block-end");
    // On the list, not on the pager: a sticky element cannot travel over its own margin.
    const hold = () => {
      release();
      held = shownBefore(nav);
      if (!held) return;
      const box = parent.getBoundingClientRect();
      const height = held.getBoundingClientRect().bottom - box.top;
      const seen = tallest.current;
      const same = seen.list === list && seen.width === box.width;
      const room = same ? Math.max(seen.height, height) : height;
      tallest.current = { list, width: box.width, height: room };
      if (room === height) return;
      const gap = Number.parseFloat(getComputedStyle(held).marginBlockEnd) || 0;
      held.style.marginBlockEnd = `${gap + room - height}px`;
    };
    hold();
    if (typeof ResizeObserver === "undefined") return release;
    const observer = new ResizeObserver(hold);
    observer.observe(parent);
    return () => {
      observer.disconnect();
      release();
    };
  }, [pager, list, settled]);

  useLayoutEffect(() => {
    if (shownStart.current === start) return;
    shownStart.current = start;
    const rows = pager.current && shownBefore(pager.current);
    const { scrollPaddingTop } = getComputedStyle(document.documentElement);
    const covered = Number.parseFloat(scrollPaddingTop) || 0;
    if (rows && rows.getBoundingClientRect().top < covered) rows.scrollIntoView({ block: "start" });
  }, [pager, start]);
}
