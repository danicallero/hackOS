import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, ...props }: React.ComponentProps<"a"> & { href: string }) =>
    createElement("a", { href, ...props }),
}));

import { KpiStrip } from "./kpi-strip";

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

describe("KpiStrip (H55, T5)", () => {
  it("draws every figure in one band, linking the ones that count a list", () => {
    act(() =>
      root.render(
        createElement(KpiStrip, {
          label: "Overview",
          items: [
            { id: "accredited", label: "Accredited", value: 12, href: "/users?view=accreditation" },
            { id: "rate", label: "Rate", value: "80%", context: "of 15" },
          ],
        }),
      ),
    );
    const band = container.querySelector('dl[aria-label="Overview"]');
    expect(band?.querySelectorAll("[data-kpi]")).toHaveLength(2);
    const link = container.querySelector('[data-kpi="accredited"] a');
    expect(link?.getAttribute("href")).toBe("/users?view=accreditation");
    expect(link?.textContent).toBe("Accredited");
    expect(container.querySelector('[data-kpi="rate"] a')).toBeNull();
    expect(container.querySelector('[data-kpi="rate"]')?.textContent).toBe("Rate80%of 15");
  });
});
