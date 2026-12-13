import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";

vi.mock("@/lib/session", () => ({ useMe: () => ({ isSponsorRep: true }), useCan: () => false }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return { api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }, ApiError };
});
vi.mock("@/lib/viewed-edition", () => ({ subscribeViewedEdition: () => () => {} }));
vi.mock("@/components/common/page-header", () => ({
  PageHeader: ({ title, primaryAction }: { title: string; primaryAction: React.ReactNode }) => (
    <header>
      <h1>{title}</h1>
      {primaryAction}
    </header>
  ),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.get).mockImplementation((async (path: string) =>
    path.endsWith("instructions")
      ? { body: { en: "Bring items", es: "", gl: "" } }
      : {
          enterprises: [{ id: 1, name: "Example" }],
          items: [{ id: 4, enterpriseId: 1, item: "Pins", location: "stand", observations: "Box" }],
        }) as typeof api.get);
  vi.mocked(api.post).mockResolvedValue({});
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("sponsor merchandising page", () => {
  it("shows the company rows and creates an item for the selected company", async () => {
    const { default: Page } = await import("./page");
    await act(async () => {
      root.render(<Page />);
    });
    expect(container.textContent).toContain("Example");
    expect(container.textContent).toContain("Pins");
    const user = userEvent.setup();
    const add = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "merchAdd",
    )!;
    await act(async () => {
      await user.click(add);
    });
    const input = document.querySelector<HTMLInputElement>("#merch-item")!;
    await act(async () => {
      await user.type(input, "Stickers");
    });
    const form = input.closest("form")!;
    await act(async () => {
      await user.click(
        [...form.querySelectorAll("button")].find((button) => button.textContent === "save")!,
      );
    });
    expect(api.post).toHaveBeenCalledWith("/api/enterprises/1/merch", {
      location: "totebag",
      item: "Stickers",
      observations: "",
    });
  });
  it("shows a deterministic load error without retry", async () => {
    const { ApiError } = await import("@/lib/api");
    vi.mocked(api.get).mockRejectedValue(new ApiError(403, "forbidden", "Forbidden"));
    const { default: Page } = await import("./page");
    await act(async () => {
      root.render(<Page />);
    });
    expect(container.textContent).toContain("apiErrorForbidden");
    expect(container.textContent).not.toContain("retry");
  });
  it("offers retry for a transient load error", async () => {
    const { ApiError } = await import("@/lib/api");
    vi.mocked(api.get).mockRejectedValue(new ApiError(503, "unavailable", "Unavailable"));
    const { default: Page } = await import("./page");
    await act(async () => {
      root.render(<Page />);
    });
    expect(container.textContent).toContain("apiErrorServer");
    expect(container.textContent).toContain("retry");
  });
  it("keeps the collapse control reachable after long instructions", async () => {
    vi.mocked(api.get).mockImplementation((async (path: string) =>
      path.endsWith("instructions")
        ? { body: { en: "Instructions. ".repeat(80), es: "", gl: "" } }
        : { enterprises: [{ id: 1, name: "Example" }], items: [] }) as typeof api.get);
    const scroll = vi.fn();
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scroll;
    try {
      const { default: Page } = await import("./page");
      await act(async () => {
        root.render(<Page />);
      });
      const user = userEvent.setup();
      await act(async () => {
        await user.click(
          [...container.querySelectorAll("button")].find((button) =>
            button.textContent?.includes("merchInstructions"),
          )!,
        );
      });
      await act(async () => {
        await user.click(
          [...container.querySelectorAll("button")].find(
            (button) => button.textContent === "hideInstructions",
          )!,
        );
      });
      expect(
        container.querySelector('[data-slot="accordion-trigger"]')?.getAttribute("aria-expanded"),
      ).toBe("false");
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(scroll).toHaveBeenCalled();
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });
});
