import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveSplitSelection, SplitView, SplitViewHeader } from "./split-view";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let mobile = false;
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => mobile }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

describe("resolveSplitSelection (H55 T3)", () => {
  it("keeps a requested item that is still listed", () => {
    expect(resolveSplitSelection(["a", "b"], "b", true)).toBe("b");
  });
  it("falls back to the first item on desktop", () => {
    expect(resolveSplitSelection(["a", "b"], "gone", true)).toBe("a");
    expect(resolveSplitSelection(["a", "b"], null, true)).toBe("a");
  });
  it("shows the list on phones until an item is picked", () => {
    expect(resolveSplitSelection(["a", "b"], null, false)).toBeNull();
  });
  it("selects nothing in an empty list", () => {
    expect(resolveSplitSelection([], null, true)).toBeNull();
  });
});

function Inbox() {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <SplitView
      label="Inbox"
      storageKey="test-inbox"
      items={["Ada", "Bea", "Cid"]}
      getKey={(item) => item}
      selectedKey={selected}
      onSelectedKeyChange={setSelected}
      renderItem={(item) => item}
      renderDetail={(item) => (
        <div data-testid="detail">
          <SplitViewHeader title={item} />
        </div>
      )}
      empty={<p>empty</p>}
    />
  );
}

describe("SplitView (H55 T3)", () => {
  let container: HTMLDivElement;
  let root: Root;
  const detail = () => container.querySelector('[data-testid="detail"]')?.textContent ?? null;
  const press = (key: string) =>
    act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });

  beforeEach(() => {
    mobile = false;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("opens the first item and moves with J and K", async () => {
    await act(async () => root.render(<Inbox />));
    expect(detail()).toBe("Ada");
    await press("j");
    await press("j");
    expect(detail()).toBe("Cid");
    await press("j");
    expect(detail()).toBe("Cid");
    await press("k");
    expect(detail()).toBe("Bea");
  });

  it("opens a clicked item", async () => {
    await act(async () => root.render(<Inbox />));
    const bea = [...container.querySelectorAll("button")].find((b) => b.textContent === "Bea");
    await act(async () => bea?.click());
    expect(detail()).toBe("Bea");
  });

  it("on phones shows the list first and Esc returns to it", async () => {
    mobile = true;
    await act(async () => root.render(<Inbox />));
    expect(detail()).toBeNull();
    await press("j");
    expect(detail()).toBe("Ada");
    await press("Escape");
    expect(detail()).toBeNull();
  });

  it("moves the focus to the item on phones, and back to its row (H55)", async () => {
    mobile = true;
    await act(async () => root.render(<Inbox />));
    expect(document.activeElement).toBe(document.body);
    const row = (name: string) =>
      [...container.querySelectorAll("button")].find((b) => b.textContent === name);
    await act(async () => row("Bea")?.click());
    expect(document.activeElement?.tagName).toBe("H2");
    expect(document.activeElement?.textContent).toBe("Bea");
    await press("Escape");
    expect(document.activeElement).toBe(row("Bea"));
  });

  it("keeps a phone on the list when it first renders as desktop", async () => {
    vi.stubGlobal("innerWidth", 390);
    await act(async () => root.render(<Inbox />));
    mobile = true;
    await act(async () => root.render(<Inbox />));
    expect(detail()).toBeNull();
    expect(container.querySelectorAll("[data-split-key]")).toHaveLength(3);
  });

  it("shows only the empty state without items", async () => {
    await act(async () =>
      root.render(
        <SplitView
          label="Inbox"
          storageKey="test-inbox"
          items={[]}
          getKey={(item: string) => item}
          selectedKey={null}
          onSelectedKeyChange={() => {}}
          renderItem={(item) => item}
          renderDetail={(item) => item}
          toolbar={<span>toolbar</span>}
          empty={<p>empty</p>}
        />,
      ),
    );
    expect(container.textContent).toBe("toolbarempty");
    const toolbar = [...container.querySelectorAll("span")].find(
      (item) => item.textContent === "toolbar",
    );
    expect(toolbar?.parentElement?.className).toContain("md:w-(--split-list-width)");
  });
});
