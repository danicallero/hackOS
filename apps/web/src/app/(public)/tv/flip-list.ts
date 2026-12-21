import { type RefObject, useLayoutEffect, useRef } from "react";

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
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) continue;
      row.animate(
        [{ transform: `translateY(${before - top}px)` }, { transform: "translateY(0)" }],
        { duration: 600, easing: "cubic-bezier(0.65, 0, 0.35, 1)" },
      );
    }
    tops.current = next;
  }, [order, ref]);
}
