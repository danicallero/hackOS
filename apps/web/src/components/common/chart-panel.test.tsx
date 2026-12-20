import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key }),
}));

import { ChartPanel } from "./chart-panel";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const types = [
  { value: "bar", label: "Bars" },
  { value: "pie", label: "Pie" },
];

describe("ChartPanel (H27, T5)", () => {
  it("offers chart type and export from one menu, with no other controls", () => {
    act(() =>
      root.render(
        createElement(
          ChartPanel,
          { title: "Meals", types, type: "bar", onTypeChange: vi.fn(), onExport: vi.fn() },
          createElement("div", { "data-chart": "" }),
        ),
      ),
    );
    const buttons = container.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.getAttribute("aria-label")).toBe("chartOptionsFor");
    expect(container.querySelector("h3")?.textContent).toBe("Meals");
    expect(container.querySelector("[data-chart]")).not.toBeNull();
  });

  it("shrinks to one line and drops the menu when there is nothing to plot", () => {
    act(() =>
      root.render(
        createElement(
          ChartPanel,
          {
            title: "Meals",
            types,
            type: "bar",
            onTypeChange: vi.fn(),
            onExport: vi.fn(),
            empty: "No data yet",
          },
          createElement("div", { "data-chart": "" }),
        ),
      ),
    );
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector("[data-chart]")).toBeNull();
    expect(container.textContent).toContain("No data yet");
  });
});
