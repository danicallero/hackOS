import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { useEdgeFade } from "./use-edge-fade";

function Scroller() {
  const ref = useRef<HTMLDivElement>(null);
  useEdgeFade(ref);
  return <div ref={ref} />;
}

describe("useEdgeFade (H55)", () => {
  it("marks only the sides that hide something", () => {
    const container = document.createElement("div");
    act(() => createRoot(container).render(<Scroller />));
    const node = container.firstElementChild as HTMLElement;
    const sides = (scrollWidth: number, scrollLeft: number) => {
      Object.defineProperties(node, {
        clientWidth: { configurable: true, value: 100 },
        scrollWidth: { configurable: true, value: scrollWidth },
      });
      node.scrollLeft = scrollLeft;
      node.dispatchEvent(new Event("scroll"));
      return [node.hasAttribute("data-fade-start"), node.hasAttribute("data-fade-end")];
    };
    expect(sides(100, 0)).toEqual([false, false]);
    expect(sides(300, 0)).toEqual([false, true]);
    expect(sides(300, 80)).toEqual([true, true]);
    expect(sides(300, 200)).toEqual([true, false]);
  });
});
