import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VALUE_BLEED } from "@/components/common/property-list";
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
  return {
    api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
    ApiError,
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }));
const viewport = vi.hoisted(() => ({ mobile: false }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => viewport.mobile }));
vi.mock("@/lib/viewed-edition", () => ({ subscribeViewedEdition: () => () => {} }));
vi.mock("@/components/common/page-header", () => ({
  PageHeader: ({
    title,
    primaryAction,
    secondaryActions,
  }: {
    title: string;
    primaryAction: React.ReactNode;
    secondaryActions?: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {secondaryActions}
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
  viewport.mobile = false;
  // Persisted filters live in web storage and would leak into the next test.
  window.sessionStorage.clear();
  vi.mocked(api.get).mockImplementation((async (path: string) =>
    path === "/api/sponsor-pages/merch"
      ? { body: { en: "Bring items", es: "", gl: "" }, shared: false }
      : path.endsWith("instructions")
        ? { body: { en: "Bring items", es: "", gl: "" } }
        : path.includes("/versions")
          ? {
              total: 2,
              versions: [
                {
                  id: 11,
                  merchId: 7,
                  enterpriseId: 1,
                  action: "deleted",
                  snapshot: { item: "Deleted Tote", location: "totebag", observations: "" },
                  previousSnapshot: null,
                  createdAt: "2026-12-13T10:00:00.000Z",
                  name: "Pat",
                  surname: "Rep",
                  restorable: true,
                },
                {
                  id: 10,
                  merchId: 7,
                  enterpriseId: 1,
                  action: "created",
                  snapshot: { item: "Deleted Tote", location: "stand", observations: "" },
                  previousSnapshot: null,
                  createdAt: "2026-12-12T10:00:00.000Z",
                  name: "Pat",
                  surname: "Rep",
                  restorable: true,
                },
              ],
            }
          : {
              enterprises: [{ id: 1, name: "Example" }],
              items: [
                { id: 4, enterpriseId: 1, item: "Pins", location: "stand", observations: "Box" },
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
  const { MerchSheet } = await import("./merch-sheet");
  const { PageHeader } = await import("@/components/common/page-header");
  await act(async () => {
    root.render(
      <MerchSheet
        scope="all"
        header={(actions, create) => (
          <PageHeader title="sponsorMerch" primaryAction={create} secondaryActions={actions} />
        )}
      />,
    );
  });
}

const buttons = () => [...document.querySelectorAll("button")];

async function click(target: string | Element) {
  const element =
    typeof target === "string"
      ? (buttons().find((candidate) => candidate.textContent === target) ??
        buttons().find((candidate) => candidate.getAttribute("aria-label")?.startsWith(target))!)
      : target;
  const user = userEvent.setup();
  await act(async () => {
    await user.click(element);
  });
}

async function type(target: string, text: string) {
  const user = userEvent.setup();
  const field = document.querySelector<HTMLElement>(target)!;
  await act(async () => {
    await user.type(field, text);
    // A timer, because an unpainted test page may never run animation frames.
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
  });
}

function twoCompanies() {
  vi.mocked(api.get).mockImplementation((async (path: string) =>
    path === "/api/sponsor-pages/merch"
      ? { body: { en: "Bring items", es: "", gl: "" }, shared: false }
      : {
          enterprises: [
            { id: 2, name: "Globex" },
            { id: 1, name: "Acme" },
          ],
          items: [
            { id: 4, enterpriseId: 1, item: "Pins", location: "stand", observations: "" },
            { id: 5, enterpriseId: 2, item: "Mugs", location: "totebag", observations: "" },
          ],
        }) as typeof api.get);
}

describe("sponsor merchandising page", () => {
  it("adds a row inline for a single-company rep", async () => {
    await renderPage();
    expect(container.textContent).toContain("Example");
    expect(container.textContent).toContain("Bring items");
    await click("merchAdd");
    await type("#merch-draft-item", "Stickers{Enter}");
    expect(api.post).toHaveBeenCalledWith("/api/enterprises/1/merch", {
      location: "totebag",
      item: "Stickers",
      observations: "",
    });
    expect(document.querySelector("#merch-draft-item")).toBeNull();
  });
  it("adds a row using the inline form", async () => {
    await renderPage();
    await click("merchAdd");
    const dialogButton = (label: string) =>
      [...document.querySelectorAll<HTMLButtonElement>("tr:has(#merch-draft-item) button")].find(
        (button) => button.getAttribute("aria-label") === label,
      )!;
    await click(dialogButton("saveNewRow"));
    expect(document.querySelector('tr:has(#merch-draft-item) [role="alert"]')?.textContent).toBe(
      "fieldRequired",
    );
    expect(api.post).not.toHaveBeenCalled();
    await click(dialogButton("discardNewRow"));
    expect(document.querySelector("#merch-draft-item")).toBeNull();
    await click("merchAdd");
    await type("#merch-draft-item", "Stickers");
    await click(dialogButton("saveNewRow"));
    expect(api.post).toHaveBeenCalledWith("/api/enterprises/1/merch", {
      location: "totebag",
      item: "Stickers",
      observations: "",
    });
  });
  it("lists rows grouped in the company order the server sends", async () => {
    twoCompanies();
    await renderPage();
    const items = [...container.querySelectorAll("table tbody tr td:first-child")].filter(
      (cell) => cell.textContent !== "merchAdd",
    );
    expect(items.map((cell) => cell.textContent)).toEqual(["Mugs", "Pins"]);
  });
  it("shows another company's row without write controls when sharing is enabled", async () => {
    vi.mocked(api.get).mockImplementation((async (path: string) =>
      path === "/api/sponsor-pages/merch"
        ? { body: { en: "Bring items", es: "", gl: "" }, shared: true }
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
    expect(container.querySelector('[aria-label="rowActionsAria"]')).toBeNull();
    expect(container.querySelector('[data-slot="editable-cell-trigger"]')).toBeNull();
  });
  it("filters by another company's rows while the rep has a single company", async () => {
    window.sessionStorage.setItem("merch-list:company", JSON.stringify(["2"]));
    vi.mocked(api.get).mockImplementation((async (path: string) =>
      path === "/api/sponsor-pages/merch"
        ? { body: { en: "", es: "", gl: "" }, shared: true }
        : {
            enterprises: [{ id: 1, name: "Example" }],
            items: [
              { id: 4, enterpriseId: 1, item: "Pins", location: "stand", observations: "" },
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
    expect(container.textContent).toContain("Mugs");
    expect(container.textContent).not.toContain("Pins");
  });
  it("adds a row for the first of several companies by default", async () => {
    twoCompanies();
    await renderPage();
    await click("merchAdd");
    await type("#merch-draft-item", "Caps{Enter}");
    expect(api.post).toHaveBeenCalledWith("/api/enterprises/2/merch", {
      location: "totebag",
      item: "Caps",
      observations: "",
    });
  });
  it("edits a field directly in the row", async () => {
    vi.mocked(api.patch).mockResolvedValue({ item: "Badges" });
    await renderPage();
    expect(
      container.querySelector('table [aria-label="editScheduleFieldAria: Pins"]'),
    ).not.toBeNull();
    await click("editScheduleFieldAria: Pins");
    await type('textarea[aria-label="merchItem"]', "{Control>}a{/Control}Badges{Enter}");
    expect(api.patch).toHaveBeenCalledWith("/api/enterprises/1/merch/4", { item: "Badges" });
    expect(container.textContent).toContain("Badges");
  });
  it("does not save an emptied item or an unchanged note", async () => {
    await renderPage();
    await click("editScheduleFieldAria: Pins");
    await type('textarea[aria-label="merchItem"]', "{Control>}a{/Control}{Backspace}{Enter}");
    await click("editScheduleFieldAria: Box");
    await type('textarea[aria-label="merchObservations"]', "{Enter}");
    expect(api.patch).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Pins");
  });
  it("keeps the editor open when a save fails", async () => {
    vi.mocked(api.patch).mockRejectedValue(new Error("boom"));
    await renderPage();
    await click("editScheduleFieldAria: Box");
    await type('textarea[aria-label="merchObservations"]', "es{Enter}");
    expect(document.querySelector('textarea[aria-label="merchObservations"]')).not.toBeNull();
  });
  it("keeps the draft when creating fails", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("boom"));
    await renderPage();
    await click("merchAdd");
    await type("#merch-draft-item", "Stickers{Enter}");
    expect(document.querySelector<HTMLInputElement>("#merch-draft-item")?.value).toBe("Stickers");
  });
  it("filters rows by search and clears filters from the empty state", async () => {
    await renderPage();
    await type("#merch-search", "zzz");
    expect(container.textContent).not.toContain("Pins");
    await click("clearFilters");
    expect(container.textContent).toContain("Pins");
  });
  it("deletes a row through the confirm dialog", async () => {
    await renderPage();
    await click("rowActionsAria");
    await click(
      [...document.querySelectorAll('[role="menuitem"]')].find(
        (item) => item.textContent === "merchDelete",
      )!,
    );
    await click("merchDelete");
    expect(api.delete).toHaveBeenCalledWith("/api/enterprises/1/merch/4");
  });
  it("shows a deterministic load error without retry", async () => {
    const { ApiError } = await import("@/lib/api");
    vi.mocked(api.get).mockRejectedValue(new ApiError(403, "forbidden", "Forbidden"));
    await renderPage();
    expect(container.textContent).toContain("apiErrorForbidden");
    expect(container.textContent).not.toContain("retry");
  });
  it("opens shared version history and restores a deleted merchandising record", async () => {
    await renderPage();
    const user = userEvent.setup();
    await act(async () => {
      await user.click(container.querySelector('button[aria-label="versionHistory"]')!);
    });
    expect(await document.body.textContent).toContain("Deleted Tote");
    expect(document.body.textContent).toContain("merchHistoryDeleted");
    expect(document.body.textContent).not.toContain("restoreMerchVersionDesc");
    await act(async () => {
      await user.click(
        [...document.body.querySelectorAll("button")].find((button) =>
          button.textContent?.startsWith("restoreVersion "),
        )!,
      );
    });
    const confirm = document.body.querySelector('section[aria-label="restoreVersionTitle"]')!;
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
    expect(confirm.closest('[data-slot="sheet-content"]')).not.toBeNull();
    expect(document.activeElement?.textContent).toBe("cancel");
    expect(confirm.textContent).toContain("restoreMerchVersionDesc");
    const otherRestores = [...document.body.querySelectorAll("button")].filter((button) =>
      button.textContent?.startsWith("restoreVersion "),
    );
    expect(otherRestores.length).toBeGreaterThan(0);
    expect(otherRestores.every((button) => button.disabled)).toBe(true);
    await act(async () => {
      await user.click(
        [...confirm.querySelectorAll("button")].find(
          (button) => button.textContent === "restoreVersion",
        )!,
      );
    });
    expect(api.post).toHaveBeenCalledWith(
      "/api/enterprises/1/merch/7/versions/11/restore",
      {},
      expect.objectContaining({
        headers: expect.objectContaining({ "Idempotency-Key": expect.any(String) }),
      }),
    );
    const reads = vi.mocked(api.get).mock.calls.map(([path]) => String(path));
    expect(reads.filter((path) => path === "/api/sponsor-merch")).toHaveLength(2);
  });
  it("cancels a restore with Escape and keeps the history panel open (H74)", async () => {
    await renderPage();
    const user = userEvent.setup();
    await act(async () => {
      await user.click(container.querySelector('button[aria-label="versionHistory"]')!);
    });
    const restoreButton = () =>
      [...document.body.querySelectorAll("button")].find((button) =>
        button.textContent?.startsWith("restoreVersion "),
      )!;
    await act(async () => {
      await user.click(restoreButton());
    });
    const confirm = () => document.body.querySelector('section[aria-label="restoreVersionTitle"]');
    expect(confirm()).not.toBeNull();
    await act(async () => {
      await user.keyboard("{Escape}");
    });
    expect(confirm()).toBeNull();
    expect(document.body.querySelector('[data-slot="sheet-content"]')).not.toBeNull();
    expect(document.activeElement).toBe(restoreButton());
    expect(api.post).not.toHaveBeenCalled();
  });
  it("reloads the history each time the panel is opened (H74)", async () => {
    await renderPage();
    const reads = () =>
      vi.mocked(api.get).mock.calls.filter(([path]) => String(path).includes("/versions")).length;
    await click("versionHistory");
    await act(async () => {
      await userEvent.setup().keyboard("{Escape}");
    });
    await click("versionHistory");
    expect(reads()).toBe(2);
  });
  it("reads the record panel's choices as full-width property rows, never a chip beside a chevron (H72)", async () => {
    twoCompanies();
    viewport.mobile = true;
    await renderPage();
    await click(buttons().find((button) => button.textContent === "PinsAcme")!);
    const sheet = document.body.querySelector('[data-slot="sheet-content"]')!;
    const triggers = [...sheet.querySelectorAll<HTMLElement>('[data-slot="select-trigger"]')];
    expect(triggers).toHaveLength(2);
    for (const trigger of triggers) {
      for (const name of VALUE_BLEED.split(" ")) expect(trigger.classList).toContain(name);
      expect(trigger.classList).not.toContain("w-fit");
    }
    expect(triggers[1].textContent).toBe("merchStand");
    expect(triggers[1].querySelector(".rounded-full")).toBeNull();
  });
  it("offers retry for a transient load error", async () => {
    const { ApiError } = await import("@/lib/api");
    vi.mocked(api.get).mockRejectedValue(new ApiError(503, "unavailable", "Unavailable"));
    await renderPage();
    expect(container.textContent).toContain("apiErrorServer");
    expect(container.textContent).toContain("retry");
  });
});
