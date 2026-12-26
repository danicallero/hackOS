import { act, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Next mirrors the History API into useSearchParams.
vi.mock("next/navigation", () => ({
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (notify) => {
          window.addEventListener("popstate", notify);
          return () => window.removeEventListener("popstate", notify);
        },
        () => window.location.search,
      ),
    ),
}));

import { useSplitItem } from "./use-split-item";

let current: ReturnType<typeof useSplitItem>;
function Probe() {
  current = useSplitItem();
  return null;
}

describe("useSplitItem (H55)", () => {
  let root: Root;
  const open = (key: string | null) => act(async () => current[1](key));
  const address = () => window.location.pathname + window.location.search;

  beforeEach(() => window.history.replaceState(null, "", "/reports?tab=x"));
  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const mount = (width: number) => {
    vi.stubGlobal("innerWidth", width);
    root = createRoot(document.createElement("div"));
    act(() => root.render(<Probe />));
  };

  it("opens the item the address names", () => {
    window.history.replaceState(null, "", "/reports?item=7");
    mount(1280);
    expect(current[0]).toBe("7");
  });

  it("replaces the address on a desktop, and never writes the same one twice", async () => {
    mount(1280);
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");
    const setter = current[1];
    await open("1");
    await open("1");
    expect(address()).toBe("/reports?tab=x&item=1");
    expect(push).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledOnce();
    expect(current[1]).toBe(setter);
  });

  it("adds an entry on a phone, so its own back returns to the list", async () => {
    mount(390);
    const before = window.history.length;
    await open("1");
    expect(window.history.length).toBe(before + 1);
    await open("2");
    expect(window.history.length).toBe(before + 1);
    await act(async () => window.history.back());
    await vi.waitFor(() => expect(address()).toBe("/reports?tab=x"));
    await vi.waitFor(() => expect(current[0]).toBeNull());
  });

  it("goes back when the item is closed, unless the person arrived on it", async () => {
    mount(390);
    await open("1");
    const back = vi.spyOn(window.history, "back");
    await open(null);
    expect(back).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(address()).toBe("/reports?tab=x"));

    window.history.replaceState(null, "", "/reports?item=7");
    await open(null);
    expect(back).toHaveBeenCalledOnce();
    expect(address()).toBe("/reports");
  });
});
