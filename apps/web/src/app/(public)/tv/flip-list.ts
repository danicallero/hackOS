import { type RefObject, useLayoutEffect, useRef } from "react";
import { animate } from "@/lib/motion";

/** Rows must carry `data-flip-key`. */
export function useFlipList(ref: RefObject<HTMLElement | null>, order: string) {
  const tops = useRef(new Map<string, number>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: `order` is the signal that rows moved.
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const next = new Map<string, number>();
    for (const row of Array.from(list.children) as HTMLElement[]) {
      const key = row.dataset.flipKey;
      if (!key) continue;
      const top = row.offsetTop;
      next.set(key, top);
      const before = tops.current.get(key);
      if (before === undefined || before === top) continue;
      animate(
        row,
        [{ transform: `translateY(${before - top}px)` }, { transform: "translateY(0)" }],
        { time: "--tv-motion-move", curve: "--tv-ease-in-out" },
      );
    }
    tops.current = next;
  }, [order, ref]);
}
