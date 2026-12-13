import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";

const session = vi.hoisted(() => ({ manager: false }));
vi.mock("@/lib/session", () => ({
  useMe: () => ({ isSponsorRep: true }),
  useCan: () => session.manager,
}));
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
  return {
    api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
    ApiError,
    isNotFoundError: (error: unknown) => (error as { status?: number })?.status === 404,
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/use-editions", () => ({ useViewedEditionKey: () => null }));
vi.mock("@/hooks/use-event-source", () => ({ useEventSource: () => ({ connected: true }) }));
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
  // Persisted filters/sort/page live in web storage; a leftover value would leak
  // into the next test's rows.
  window.sessionStorage.clear();
  resetServerStateForTests();
  session.manager = false;
  vi.mocked(api.get).mockImplementation((async (path: string) =>
    path === "/api/sponsor-pages/merch"
      ? { body: { en: "Bring items", es: "", gl: "" }, shared: false }
      : {
          enterprises: [{ id: 1, name: "Example" }],
          items: [
            {
              id: 4,
              enterpriseId: 1,
              enterpriseName: "Example",
              item: "Pins",
              location: "stand",
              observations: "Box",
            },
          ],
        }) as typeof api.get);
  vi.mocked(api.post).mockResolvedValue({});
  vi.mocked(api.put).mockResolvedValue({});
  vi.mocked(api.delete).mockResolvedValue(undefined);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  if (root) act(() => root.unmount());
  container?.remove();
});

async function renderPage() {
  const { default: Page } = await import("./page");
  await act(async () => {
    root.render(<Page />);
  });
}

async function clickButton(label: string) {
  const user = userEvent.setup();
  const button = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === label,
  )!;
  await act(async () => {
    await user.click(button);
  });
}

async function openAddPanel() {
  await clickButton("merchAdd");
  const input = document.querySelector<HTMLInputElement>("#merch-item")!;
  const user = userEvent.setup();
  await act(async () => {
    await user.type(input, "Stickers");
  });
  return input;
}

async function submitPanel() {
  const user = userEvent.setup();
  // The save button sits in the panel footer, outside the form, linked by `form`.
  const save = document.querySelector<HTMLButtonElement>('button[form="merch-form"]')!;
  await act(async () => {
    await user.click(save);
  });
}

describe("sponsor merchandising page", () => {
  it("shows the rows and creates an item for a single-company rep", async () => {
    await renderPage();
    // One company: its column, filter and picker would only repeat it.
    expect(container.textContent).not.toContain("Example");
    expect(container.textContent).toContain("Pins");
    await openAddPanel();
    await submitPanel();
    expect(api.post).toHaveBeenCalledWith("/api/enterprises/1/merch", {
      location: "totebag",
      item: "Stickers",
      observations: "",
    });
  });
  it("shows every company name when the rep has more than one company", async () => {
    vi.mocked(api.get).mockImplementation((async (path: string) =>
      path === "/api/sponsor-pages/merch"
        ? { body: { en: "Bring items", es: "", gl: "" }, shared: false }
        : {
            enterprises: [
              { id: 1, name: "Acme" },
              { id: 2, name: "Globex" },
            ],
            items: [
              {
                id: 4,
                enterpriseId: 1,
                enterpriseName: "Acme",
                item: "Pins",
                location: "stand",
                observations: "",
              },
              {
                id: 5,
                enterpriseId: 2,
                enterpriseName: "Globex",
                item: "Mugs",
                location: "totebag",
                observations: "",
              },
            ],
          }) as typeof api.get);
    await renderPage();
    expect(container.textContent).toContain("Acme");
    expect(container.textContent).toContain("Globex");
  });
  it("filters rows by search and clears filters from the empty state", async () => {
    await renderPage();
    expect(container.textContent).toContain("Pins");
    const user = userEvent.setup();
    const search = document.querySelector<HTMLInputElement>("#merch-search")!;
    await act(async () => {
      await user.type(search, "pin");
    });
    expect(container.textContent).toContain("Pins");
    await act(async () => {
      await user.type(search, "zzz");
    });
    expect(container.textContent).not.toContain("Pins");
    expect(container.textContent).toContain("clearFilters");
  });
  it("edits a row through the panel footer save button", async () => {
    await renderPage();
    const user = userEvent.setup();
    const edit = document.querySelector<HTMLButtonElement>('[aria-label="merchEditNamed"]')!;
    await act(async () => {
      await user.click(edit);
    });
    await submitPanel();
    expect(api.put).toHaveBeenCalledWith("/api/enterprises/1/merch/4", {
      location: "stand",
      item: "Pins",
      observations: "Box",
    });
  });
  it("deletes a row from its row action through the confirm dialog", async () => {
    await renderPage();
    const user = userEvent.setup();
    const remove = document.querySelector<HTMLButtonElement>('[aria-label="merchDeleteNamed"]')!;
    await act(async () => {
      await user.click(remove);
    });
    await clickButton("merchDelete");
    expect(api.delete).toHaveBeenCalledWith("/api/enterprises/1/merch/4");
  });
  it("keeps the panel open with an error when saving fails", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("boom"));
    await renderPage();
    await openAddPanel();
    await submitPanel();
    expect(document.querySelector("#merch-form")).not.toBeNull();
    expect(document.body.textContent).toContain("merchSaveError");
  });
  it("shows a deterministic load error without retry", async () => {
    const { ApiError } = await import("@/lib/api");
    vi.mocked(api.get).mockRejectedValue(new ApiError(403, "forbidden", "Forbidden"));
    await renderPage();
    expect(container.textContent).toContain("apiErrorForbidden");
    expect(container.textContent).not.toContain("retry");
  });
  it("offers retry for a transient load error", async () => {
    const { ApiError } = await import("@/lib/api");
    vi.mocked(api.get).mockRejectedValue(new ApiError(503, "unavailable", "Unavailable"));
    await renderPage();
    expect(container.textContent).toContain("apiErrorServer");
    expect(container.textContent).toContain("retry");
  });
  it("keeps the collapse control reachable after long instructions", async () => {
    vi.mocked(api.get).mockImplementation((async (path: string) =>
      path === "/api/sponsor-pages/merch"
        ? { body: { en: "Instructions. ".repeat(80), es: "", gl: "" }, shared: false }
        : { enterprises: [{ id: 1, name: "Example" }], items: [] }) as typeof api.get);
    await renderPage();
    await act(async () => {
      const user = userEvent.setup();
      await user.click(
        [...container.querySelectorAll("button")].find((button) =>
          button.textContent?.includes("merchInstructions"),
        )!,
      );
    });
    await act(async () => {
      const user = userEvent.setup();
      await user.click(
        [...container.querySelectorAll("button")].find(
          (button) => button.textContent === "hideInstructions",
        )!,
      );
    });
    expect(container.querySelector('[data-slot="accordion-trigger"]')).not.toBeNull();
    expect(
      container.querySelector('[data-slot="accordion-trigger"]')?.getAttribute("aria-expanded"),
    ).toBe("false");
  });
  it("shows another company's row without edit or delete actions", async () => {
    vi.mocked(api.get).mockImplementation((async (path: string) =>
      path === "/api/sponsor-pages/merch"
        ? { body: { en: "", es: "", gl: "" }, shared: true }
        : {
            enterprises: [{ id: 1, name: "Example" }],
            items: [
              {
                id: 9,
                enterpriseId: 2,
                enterpriseName: "Rival",
                item: "Mugs",
                location: "stand",
                observations: "",
              },
            ],
          }) as typeof api.get);
    await renderPage();
    expect(container.textContent).toContain("Rival");
    expect(container.textContent).toContain("Mugs");
    expect(container.querySelector('[aria-label="merchEditNamed"]')).toBeNull();
    expect(container.querySelector('[aria-label="merchDeleteNamed"]')).toBeNull();
    expect(container.querySelector('[role="switch"]')).toBeNull();
  });
  it("lets sponsor managers control the page sharing switch", async () => {
    session.manager = true;
    vi.mocked(api.put).mockResolvedValue({ body: { en: "", es: "", gl: "" }, shared: true });
    await renderPage();
    const toggle = container.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await act(async () => {
      await userEvent.setup().click(toggle);
    });
    expect(api.put).toHaveBeenCalledWith("/api/sponsor-pages/merch", { shared: true });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });
});
