import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SegmentedControl } from "./segmented-control";

const ITEMS = [
  { value: "one", label: "One" },
  { value: "two", label: "Two" },
] as const;

function Harness({
  value,
  onValueChange = () => {},
}: {
  value: "one" | "two";
  onValueChange?: (v: "one" | "two") => void;
}) {
  return createElement(SegmentedControl<"one" | "two">, {
    label: "Sections",
    value,
    onValueChange,
    items: ITEMS,
  });
}

describe("SegmentedControl", () => {
  let container: HTMLDivElement;
  let root: Root;
  const scrollTo = vi.fn();

  beforeEach(() => {
    scrollTo.mockClear();
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      value: scrollTo,
    });
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
      configurable: true,
      get: () => 600,
    });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get: () => 200,
    });
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get: () => 100,
    });
    Object.defineProperty(HTMLElement.prototype, "offsetLeft", {
      configurable: true,
      get: () => 400,
    });
    window.matchMedia = ((query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("scrolls the selected tab into view along the line and follows later changes", async () => {
    act(() => root.render(createElement(Harness, { value: "two" })));
    expect(scrollTo).toHaveBeenCalledWith({ left: 350, behavior: "auto" });
    // docs/design/ui-standard.md §3: a segmented scope control, never a full-width bar.
    expect(container.querySelector("fieldset")?.className).toContain("w-fit");

    scrollTo.mockClear();
    await act(async () => {
      root.render(createElement(Harness, { value: "one" }));
      await Promise.resolve();
    });
    expect(scrollTo).toHaveBeenCalled();
  });

  it("is one named radio group that reports the chosen option", () => {
    const onValueChange = vi.fn();
    act(() => root.render(createElement(Harness, { value: "one", onValueChange })));
    expect(container.querySelector("legend")?.textContent).toBe("Sections");
    const radios = container.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios).toHaveLength(2);
    expect(radios[0].checked).toBe(true);
    expect(new Set([...radios].map((radio) => radio.name)).size).toBe(1);
    act(() => radios[1].click());
    expect(onValueChange).toHaveBeenCalledWith("two");
  });
});
