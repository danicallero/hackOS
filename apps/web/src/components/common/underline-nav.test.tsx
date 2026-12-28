import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { UnderlineNav } from "./underline-nav";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key }),
}));

let container: HTMLDivElement;
let root: Root;
let available = 1000;

beforeEach(() => {
  available = 1000;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get: () => 100,
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => available,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const links = (current: string) =>
  ["one", "two", "three", "four"].map((key) => ({
    href: `/page?tab=${key}`,
    label: key,
    current: key === current,
  }));

const visibleLinks = () => [...container.querySelectorAll("nav a")].map((link) => link.textContent);

describe("UnderlineNav (docs/design/ui-standard.md §3)", () => {
  it("marks the current link view with aria-current", () => {
    act(() => root.render(<UnderlineNav label="Views" items={links("two")} />));
    expect(container.querySelector("nav")?.getAttribute("aria-label")).toBe("Views");
    expect(visibleLinks()).toEqual(["one", "two", "three", "four"]);
    expect(container.querySelector('[aria-current="page"]')?.textContent).toBe("two");
  });

  it("moves views that do not fit into More and keeps the current one in the row", () => {
    // Four 100 px views and a 100 px More button in 250 px: one view fits beside More.
    available = 250;
    act(() => root.render(<UnderlineNav label="Views" items={links("four")} />));
    expect(visibleLinks()).toEqual(["four"]);
    expect(container.textContent).toContain("more");
  });

  it("uses the tablist pattern for in-page views", () => {
    const onValueChange = vi.fn();
    act(() =>
      root.render(
        <Tabs value="b" onValueChange={onValueChange}>
          <UnderlineNav
            label="Sections"
            value="b"
            onValueChange={onValueChange}
            items={[
              { value: "a", label: "A", unsaved: true },
              { value: "b", label: "B", count: 3 },
            ]}
          />
          <TabsContent value="a">Panel A</TabsContent>
          <TabsContent value="b">Panel B</TabsContent>
        </Tabs>,
      ),
    );
    const tabs = [...container.querySelectorAll('[role="tab"]')];
    expect(container.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe(
      "Sections",
    );
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    expect(tabs[0].textContent).toContain("unsavedChanges");
    expect(tabs[1].textContent).toContain("3");
    expect(container.textContent).toContain("Panel B");
    act(() => {
      tabs[0].dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    });
    expect(onValueChange).toHaveBeenCalledWith("a");
  });
});

describe("the More menu (H55)", () => {
  const views = [
    { value: "a", label: "A" },
    { value: "b", label: "B" },
    { value: "c", label: "C" },
  ];
  function Views({ marks = {} }: { marks?: { unsaved?: boolean; count?: number } }) {
    const [value, setValue] = useState("a");
    return (
      <Tabs value={value} onValueChange={setValue}>
        <UnderlineNav
          label="Sections"
          value={value}
          onValueChange={setValue}
          items={views.map((view) => (view.value === "c" ? { ...view, ...marks } : view))}
        />
        {views.map((view) => (
          <TabsContent key={view.value} value={view.value}>
            Panel {view.label}
          </TabsContent>
        ))}
      </Tabs>
    );
  }
  const more = () => container.querySelector<HTMLElement>('[aria-haspopup="menu"]');

  beforeEach(() => {
    available = 250;
  });

  it("stands beside the tabs, never among them", () => {
    act(() => root.render(<Views />));
    expect(more()?.closest('[role="tablist"]')).toBeNull();
    const inside = container.querySelector('[role="tablist"]')?.children ?? [];
    expect([...inside].map((child) => child.getAttribute("role"))).toEqual(["tab"]);
  });

  it("focuses the tab of the view chosen in it", async () => {
    const user = userEvent.setup();
    act(() => root.render(<Views />));
    await act(async () => user.click(more()!));
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (node) => node.textContent === "C",
    );
    await act(async () => user.click(item!));
    await vi.waitFor(() => expect(document.activeElement?.getAttribute("role")).toBe("tab"));
    expect(document.activeElement?.textContent).toBe("C");
  });

  it("says what the views it holds say, unsaved changes first", () => {
    act(() => root.render(<Views />));
    expect(more()?.textContent).toBe("more");
    act(() => root.render(<Views marks={{ count: 4 }} />));
    expect(more()?.textContent).toBe("morehiddenViewsNoted");
    act(() => root.render(<Views marks={{ count: 4, unsaved: true }} />));
    expect(more()?.textContent).toBe("moreunsavedChanges");
  });
});

describe("links to views of the same route (H55)", () => {
  const render = () =>
    act(() =>
      root.render(
        <UnderlineNav
          label="Views"
          items={[
            { href: "?tab=profile", label: "Profile", current: true },
            { href: "?tab=attendance", label: "Attendance", current: false },
            { href: "/certificates", label: "Certificates", current: false },
          ]}
        />,
      ),
    );
  const link = (name: string) =>
    [...container.querySelectorAll("a")].find((anchor) => anchor.textContent === name)!;
  const click = (anchor: HTMLAnchorElement, init: MouseEventInit = {}) => {
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
    act(() => anchor.dispatchEvent(event));
    return event;
  };

  beforeEach(() => window.history.replaceState(null, "", "/users/7?tab=profile"));

  it("switch in place, replacing the entry instead of loading a new page", () => {
    render();
    const replace = vi.spyOn(window.history, "replaceState");
    expect(click(link("Attendance")).defaultPrevented).toBe(true);
    expect(replace).toHaveBeenCalledWith(
      null,
      "",
      expect.objectContaining({ search: "?tab=attendance" }),
    );
    expect(window.location.search).toBe("?tab=attendance");
  });

  it("leave other routes and modified clicks to the router and the browser", () => {
    render();
    const stop = (event: Event) => event.preventDefault();
    window.addEventListener("click", stop);
    try {
      expect(click(link("Certificates")).defaultPrevented).toBe(true);
      expect(click(link("Attendance"), { metaKey: true }).defaultPrevented).toBe(true);
      expect(window.location.pathname + window.location.search).toBe("/users/7?tab=profile");
    } finally {
      window.removeEventListener("click", stop);
    }
  });
});
