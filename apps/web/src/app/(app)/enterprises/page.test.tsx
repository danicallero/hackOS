import { getAllByRole, getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { Enterprise } from "@/lib/enterprises";
import { invalidateServerState } from "@/lib/server-state";

const { toastError, toastSuccess } = vi.hoisted(() => ({
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/enterprises",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/use-event-source", () => ({ useEventSource: () => ({ connected: true }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/lib/session", () => ({
  useCan: () => true,
  useMe: () => null,
  useSessionContext: () => ({ canAny: () => true }),
}));
vi.mock("@/lib/toast", () => ({ toast: { error: toastError, success: toastSuccess } }));
const t = (key: string, values: Record<string, string | number> = {}) =>
  [key, ...Object.values(values)].join(" ");
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const patch = vi.mocked(api.patch);
const post = vi.mocked(api.post);

const enterprise = (overrides: Partial<Enterprise>) =>
  ({
    id: 1,
    name: "Acme",
    website: null,
    logo_url: null,
    logo_negative_url: null,
    priority: 1,
    kind: "sponsor",
    position: null,
    visibility: "hidden",
    available_from: null,
    ...overrides,
  }) as Enterprise;

describe("enterprises table (H43, H44, H45)", () => {
  let container: HTMLDivElement;
  let root: Root;
  let rows: Enterprise[];

  beforeEach(async () => {
    window.sessionStorage.clear();
    invalidateServerState(["enterprises", "list"]);
    for (const mock of [patch, post, toastError, toastSuccess]) mock.mockReset();
    rows = [enterprise({}), enterprise({ id: 2, name: "Globex", visibility: "visible" })];
    vi.mocked(api.get).mockImplementation((async () => ({ enterprises: rows })) as typeof api.get);
    patch.mockImplementation((async (path: string, body: Partial<Enterprise>) => ({
      ...rows.find((row) => path.endsWith(`/${row.id}`)),
      ...body,
    })) as typeof api.patch);
    post.mockResolvedValue({ updated: [] });
    // Wide enough for the table, so the narrow list is not mounted beside it.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const { default: EnterprisesPage } = await import("./page");
    await act(async () => root.render(<EnterprisesPage />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const row = (name: string) => getByRole(container, "row", { name: new RegExp(name) });

  it("opens the company from its row and edits nothing in place (docs/design/ui-standard.md §3)", () => {
    expect(getByRole(row("Acme"), "link", { name: "Acme" }).getAttribute("href")).toBe(
      "/enterprises/1",
    );
    for (const role of ["textbox", "combobox", "switch"] as const) {
      expect(queryByRole(container, role)).toBeNull();
    }
  });

  it("hides the group column while every company shares it", () => {
    const headers = getAllByRole(container, "columnheader").map((th) => th.textContent);
    expect(headers.some((text) => text?.includes("enterpriseKindLabel"))).toBe(false);
  });

  it("replaces the toolbar with bulk visibility while rows are selected", async () => {
    const user = userEvent.setup();
    await act(async () => user.click(getAllByRole(row("Acme"), "checkbox")[0]));
    expect(queryByRole(container, "searchbox")).toBeNull();
    await act(async () => user.click(getByRole(container, "button", { name: "makeVisible" })));
    expect(post).toHaveBeenCalledWith("/api/enterprises/visibility", { ids: [1], visible: true });
  });

  it("changes one enterprise's visibility from its menu", async () => {
    const user = userEvent.setup();
    await act(async () =>
      user.click(getByRole(row("Acme"), "button", { name: "rowActionsAria Acme" })),
    );
    await act(async () =>
      user.click(getByRole(document.body, "menuitem", { name: "makeVisible" })),
    );
    expect(post).toHaveBeenCalledWith("/api/enterprises/visibility", { ids: [1], visible: true });
  });

  it("undoes a visibility change only for the companies it changed", async () => {
    const user = userEvent.setup();
    for (const name of ["Acme", "Globex"]) {
      await act(async () => user.click(getAllByRole(row(name), "checkbox")[0]));
    }
    await act(async () => user.click(getByRole(container, "button", { name: "makeVisible" })));
    await act(async () => toastSuccess.mock.calls[0][1].undo());
    expect(post).toHaveBeenLastCalledWith("/api/enterprises/visibility", {
      ids: [1],
      visible: false,
    });
  });

  it("offers no Undo when the change clears a scheduled publication", async () => {
    rows = [enterprise({ available_from: "2027-01-01T00:00:00.000Z" })];
    invalidateServerState(["enterprises", "list"]);
    const { default: EnterprisesPage } = await import("./page");
    await act(async () => root.render(<EnterprisesPage key="scheduled" />));
    const user = userEvent.setup();
    await act(async () => user.click(getAllByRole(row("Acme"), "checkbox")[0]));
    await act(async () => user.click(getByRole(container, "button", { name: "makeVisible" })));
    expect(toastSuccess.mock.calls[0][1].undo).toBeUndefined();
  });

  it("offers to clear a search without results", async () => {
    const user = userEvent.setup();
    await act(async () => user.type(getByRole(container, "searchbox"), "zzz"));
    expect(queryByRole(container, "link", { name: "Acme" })).toBeNull();
    await act(async () => user.click(getByRole(container, "button", { name: "clearFilters" })));
    expect(getByRole(container, "link", { name: "Acme" })).toBeTruthy();
  });

  it("creates an enterprise with only its name filled", async () => {
    post.mockResolvedValue({ id: 4, name: "Acme" });
    const user = userEvent.setup();
    await act(async () =>
      user.click(getAllByRole(container, "button", { name: "createEnterprise" })[0]),
    );
    await act(async () =>
      user.type(getByRole(document.body, "textbox", { name: /^name/ }), "Acme"),
    );
    await act(async () =>
      user.click(
        getByRole(getByRole(document.body, "dialog"), "button", { name: "createEnterprise" }),
      ),
    );
    expect(post).toHaveBeenCalledWith(
      "/api/enterprises",
      expect.objectContaining({ name: "Acme", kind: "sponsor", visibility: "hidden" }),
    );
  });
});
