import { act, createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key }),
}));

import { ChartPanel } from "./chart-panel";

const dom = setupReactRoot();

const types = [
  { value: "bar", label: "Bars" },
  { value: "pie", label: "Pie" },
];

describe("ChartPanel (H27, T5)", () => {
  it("offers chart type and export from one menu, with no other controls", () => {
    act(() =>
      dom.root.render(
        createElement(
          ChartPanel,
          { title: "Meals", types, type: "bar", onTypeChange: vi.fn(), onExport: vi.fn() },
          createElement("div", { "data-chart": "" }),
        ),
      ),
    );
    const buttons = dom.container.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.getAttribute("aria-label")).toBe("chartOptionsFor");
    expect(dom.container.querySelector("h3")?.textContent).toBe("Meals");
    expect(dom.container.querySelector("[data-chart]")).not.toBeNull();
  });

  it("shrinks to one line and drops the menu when there is nothing to plot", () => {
    act(() =>
      dom.root.render(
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
    expect(dom.container.querySelector("button")).toBeNull();
    expect(dom.container.querySelector("[data-chart]")).toBeNull();
    expect(dom.container.textContent).toContain("No data yet");
  });
});
