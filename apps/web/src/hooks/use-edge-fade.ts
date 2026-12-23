"use client";

import { type RefObject, useLayoutEffect } from "react";

/**
 * Marks the sides of a sideways scroller that hide something; the `edge-fade` utility draws them.
 * The attributes are written on the node because the scroll position changes them on every frame.
 */
export function useEdgeFade(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => {
      let start = node.scrollLeft > 1;
      let end = node.scrollWidth - node.clientWidth - node.scrollLeft > 1;
      const focused = document.activeElement;
      if (
        (start || end) &&
        focused !== node &&
        node.contains(focused) &&
        focused?.matches(":focus-visible")
      ) {
        const fade = Number.parseFloat(getComputedStyle(node).scrollPaddingLeft) || 0;
        const bounds = node.getBoundingClientRect();
        const item = focused.getBoundingClientRect();
        if (item.left < bounds.left + fade) start = false;
        if (item.right > bounds.right - fade) end = false;
      }
      node.toggleAttribute("data-fade-start", start);
      node.toggleAttribute("data-fade-end", end);
    };
    update();
    node.addEventListener("scroll", update, { passive: true });
    node.addEventListener("focusin", update);
    node.addEventListener("focusout", update);
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    const observeContent = () => {
      resize?.observe(node);
      for (const child of node.children) resize?.observe(child);
    };
    observeContent();
    const content = new MutationObserver(() => {
      observeContent();
      update();
    });
    content.observe(node, { childList: true });
    return () => {
      node.removeEventListener("scroll", update);
      node.removeEventListener("focusin", update);
      node.removeEventListener("focusout", update);
      resize?.disconnect();
      content.disconnect();
    };
  }, [ref]);
}
