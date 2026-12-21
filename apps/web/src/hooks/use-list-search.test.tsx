import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

import { SearchField } from "@/components/common/search-field";
import { matchesSearch } from "@/lib/search-text";
import { LIST_SEARCH_DEBOUNCE_MS, useListSearch } from "./use-list-search";

let container: HTMLDivElement;
let root: Root;
const seen: Array<ReturnType<typeof useListSearch>> = [];

function Harness() {
  const search = useListSearch();
  const [, rerender] = useState(0);
  seen.push(search);
  return (
    <>
      <SearchField label="Search" value={search.value} onValueChange={search.setValue} />
      <output>{search.query}</output>
      <button type="button" onClick={() => rerender((n) => n + 1)}>
        rerender
      </button>
    </>
  );
}

function type(value: string) {
  const input = container.querySelector("input");
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input?.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  seen.length = 0;
  window.history.replaceState(null, "", "/list?tab=all");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe("useListSearch (H55)", () => {
  it("restores the query from ?q= after mount", () => {
    window.history.replaceState(null, "", "/list?q=ada");
    act(() => root.render(<Harness />));
    expect(container.querySelector("input")?.value).toBe("ada");
    expect(container.querySelector("output")?.textContent).toBe("ada");
  });

  it("debounces the query and mirrors it to the URL", () => {
    act(() => root.render(<Harness />));
    type("lin");
    expect(container.querySelector("output")?.textContent).toBe("");
    act(() => vi.advanceTimersByTime(LIST_SEARCH_DEBOUNCE_MS));
    expect(container.querySelector("output")?.textContent).toBe("lin");
    expect(window.location.search).toBe("?tab=all&q=lin");
  });

  it("never rewrites a canonical URL and keeps its setter stable (R003)", () => {
    window.history.replaceState(null, "", "/list?q=ada");
    const replace = vi.spyOn(window.history, "replaceState");
    act(() => root.render(<Harness />));
    act(() => container.querySelector<HTMLButtonElement>("button:not([aria-label])")?.click());
    act(() => vi.advanceTimersByTime(LIST_SEARCH_DEBOUNCE_MS * 2));
    expect(replace).not.toHaveBeenCalled();
    expect(new Set(seen.map((s) => s.setValue)).size).toBe(1);
    replace.mockRestore();
  });

  it("clears at once with Esc or ✕ and drops ?q=", () => {
    window.history.replaceState(null, "", "/list?q=ada");
    act(() => root.render(<Harness />));
    const input = container.querySelector("input");
    act(() => {
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(input?.value).toBe("");
    expect(container.querySelector("output")?.textContent).toBe("");
    expect(window.location.search).toBe("");

    type("bo");
    act(() =>
      container.querySelector<HTMLButtonElement>('button[aria-label="clearSearch"]')?.click(),
    );
    expect(input?.value).toBe("");
    expect(document.activeElement).toBe(input);
  });

  it("lets Esc through when the field is already empty", () => {
    act(() => root.render(<Harness />));
    const outer = vi.fn();
    container.addEventListener("keydown", outer);
    act(() => {
      container
        .querySelector("input")
        ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(outer).toHaveBeenCalledOnce();
  });
});

describe("matchesSearch", () => {
  it("ignores case and accents, and matches everything for an empty query", () => {
    expect(matchesSearch("José Núñez", "JOSE nunez")).toBe(true);
    expect(matchesSearch("A Coruña", "jose")).toBe(false);
    expect(matchesSearch("anything", "  ")).toBe(true);
  });
});
