"use client";

import { useCallback, useEffect, useRef } from "react";
import { TabsList } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/**
 * Changes how the same data is shown (Table | Calendar), never which data or
 * which page: views are an `UnderlineNav` (docs/ui-standard.md §3). 2–4
 * options, as wide as they are, at the toolbar's end. On a narrow viewport the
 * line scrolls and the selected option stays in view.
 */
export function SegmentedControl({
  className,
  ref,
  ...props
}: React.ComponentProps<typeof TabsList>) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      listRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const reveal = () => {
      const active = list.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
      if (!active || list.scrollWidth <= list.clientWidth) return;
      const left = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth";
      list.scrollTo({ left: Math.max(0, left), behavior });
    };
    reveal();
    const observer = new MutationObserver(reveal);
    observer.observe(list, { attributes: true, attributeFilter: ["data-state"], subtree: true });
    return () => observer.disconnect();
  }, []);

  return (
    <TabsList
      ref={setRef}
      className={cn(
        "w-fit max-w-full overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-none [&::-webkit-scrollbar]:hidden [&_[data-slot=tabs-trigger]]:flex-none",
        className,
      )}
      {...props}
    />
  );
}
