import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, vars?: Record<string, unknown>) =>
      vars ? `${key} ${JSON.stringify(vars)}` : key,
  }),
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/components/common/filter-menu", () => ({
  FilterMenu: () => <div data-testid="filters" />,
}));

import { type ListSelection, ListToolbar } from "./list-toolbar";

function render(props: { scope?: React.ReactNode; selection?: ListSelection } = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  act(() =>
    createRoot(container).render(
      <ListToolbar
        search={{ label: "Search", value: "", onValueChange: () => {} }}
        filters={[{ id: "kind" } as never]}
        actions={<button type="button">Export</button>}
        {...props}
      />,
    ),
  );
  return container;
}

describe("ListToolbar", () => {
  it("puts search, filter, a phone list's order and actions on one row, in that order", () => {
    const toolbar = render().querySelector("fieldset");
    const children = [...(toolbar?.children ?? [])];
    expect(children[0]?.querySelector("input")).not.toBeNull();
    expect(children[1]?.getAttribute("data-testid")).toBe("filters");
    expect(children[2]?.getAttribute("data-slot")).toBe("toolbar-sort");
    expect(children[3]?.textContent).toBe("Export");
    expect(children[3]?.className).toContain("ml-auto");
  });

  it("sizes the search for a toolbar, not the whole row, once the list is wide", () => {
    const search = render().querySelector("input")?.parentElement;
    expect(search?.className).toContain("@3xl:w-[clamp(20rem,32cqw,25rem)]");
    expect(search?.className).toContain("flex-1");
  });

  it("never lets filters and actions squeeze the search into a sliver on a phone", () => {
    const search = render().querySelector("input")?.parentElement;
    expect(search?.className).toContain("min-w-[min(100%,9rem)]");
  });

  it("keeps another representation at the trailing end with the actions", () => {
    const container = render({ scope: <div data-testid="scope" /> });
    const scope = container.querySelector("[data-testid=scope]");
    expect(scope?.parentElement?.className).toContain("ml-auto");
    expect(scope?.parentElement?.textContent).toContain("Export");
  });

  it("replaces the toolbar with the selection bar while rows are selected", () => {
    const onClear = vi.fn();
    const container = render({
      selection: { count: 3, actions: <button type="button">Hide</button>, onClear },
    });
    expect(container.querySelector("input")).toBeNull();
    const bar = container.querySelector("[data-selection-bar]");
    expect(bar?.textContent).toContain('selectedCount {"count":3}');
    expect(bar?.textContent).toContain("Hide");
    const clear = [...(bar?.querySelectorAll("button") ?? [])].find(
      (button) => button.textContent === "clearSelection",
    );
    act(() => clear?.click());
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("announces the selection once, from a region that is already there (H55)", () => {
    const status = (count: number) =>
      render({ selection: { count, actions: null, onClear: () => {} } }).querySelectorAll(
        '[role="status"]',
      );
    expect([...status(0)].map((node) => node.textContent)).toEqual([""]);
    expect([...status(2)].map((node) => node.textContent)).toEqual(['selectedCount {"count":2}']);
  });

  it("moves the focus to the search when the bar it was in goes away (H55)", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    function Selecting() {
      const [count, setCount] = useState(2);
      return (
        <ListToolbar
          search={{ label: "Search", value: "", onValueChange: () => {} }}
          selection={{ count, actions: null, onClear: () => setCount(0) }}
        />
      );
    }
    act(() => createRoot(container).render(<Selecting />));
    const clear = container.querySelector("button");
    act(() => clear?.focus());
    act(() => clear?.click());
    expect(document.activeElement).toBe(container.querySelector("input"));
  });

  it("shows the toolbar when nothing is selected", () => {
    const container = render({
      selection: { count: 0, actions: null, onClear: () => {} },
    });
    expect(container.querySelector("[data-selection-bar]")).toBeNull();
    expect(container.querySelector("input")).not.toBeNull();
  });
});
