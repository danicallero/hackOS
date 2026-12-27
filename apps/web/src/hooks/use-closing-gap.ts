"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";
import { animate } from "@/lib/motion";

const MOVE = { time: "--motion-base", curve: "--ease-move" } as const;
const APPEAR = { time: "--motion-base", curve: "--ease-fade" } as const;

interface Rows {
  tops: Map<Element, number>;
  height: number;
}

/** How far down it is right now, counting a move that has not finished. */
function drift(row: HTMLElement) {
  const { transform } = getComputedStyle(row);
  return transform === "none" || typeof DOMMatrix === "undefined"
    ? 0
    : new DOMMatrix(transform).m42;
}

const marginOf = (element: HTMLElement) =>
  Number.parseFloat(getComputedStyle(element).marginBottom) || 0;

/** The only row that left or entered, or null when more than that changed. */
function onlyChange(before: Element[], now: Element[]) {
  const stayed = before.filter((row) => now.includes(row));
  const entered = now.filter((row) => !before.includes(row));
  const kept = now.filter((row) => before.includes(row));
  if (before.length - stayed.length + entered.length !== 1) return null;
  return kept.every((row, index) => row === stayed[index]) ? { kept, entered } : null;
}

/**
 * When one row leaves or enters a list, the rest close up or make room, and what is below the list
 * goes with them. A search or a new order changes several rows at once, and that never moves.
 */
export function useClosingGap(list: RefObject<HTMLElement | null>) {
  const last = useRef<Rows | null>(null);
  const below = useRef<Animation | undefined>(undefined);
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const rows = [...element.children] as HTMLElement[];
    const topOf = (row: HTMLElement) =>
      row.offsetParent === element ? row.offsetTop : row.offsetTop - element.offsetTop;
    const now: Rows = {
      tops: new Map(rows.map((row) => [row, topOf(row)])),
      height: element.offsetHeight,
    };
    const before = last.current;
    last.current = now;
    const change = before && onlyChange([...before.tops.keys()], rows);
    if (!change) return;
    for (const row of change.kept as HTMLElement[]) {
      const from = (before.tops.get(row) ?? 0) - (now.tops.get(row) ?? 0);
      if (from)
        animate(
          row,
          [{ transform: `translateY(${from + drift(row)}px)` }, { transform: "none" }],
          MOVE,
        );
    }
    for (const row of change.entered) animate(row, [{ opacity: 0 }, { opacity: 1 }], APPEAR);
    const moving = marginOf(element);
    below.current?.cancel();
    const rest = marginOf(element);
    below.current = animate(
      element,
      [{ marginBottom: `${moving + before.height - now.height}px` }, { marginBottom: `${rest}px` }],
      MOVE,
    );
  });
}
