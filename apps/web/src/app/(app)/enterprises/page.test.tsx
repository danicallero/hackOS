import { getAllByRole, getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { invalidateServerState } from "@/lib/server-state";
import type { Enterprise } from "./shared";

const toastError = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/enterprises",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/hooks/use-event-source", () => ({ useEventSource: () => ({ connected: true }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/lib/session", () => ({
  useCan: () => true,
  useMe: () => null,
  useSessionContext: () => ({ canAny: () => true }),
}));
vi.mock("@/lib/toast", () => ({ toast: { error: toastError, success: vi.fn() } }));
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
    for (const mock of [patch, post, toastError]) mock.mockReset();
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

  async function edit(name: string, field: string, value: string) {
    const user = userEvent.setup();
    await act(async () => user.click(getByRole(row(name), "button", { name: new RegExp(field) })));
    const input = getByRole(row(name), "textbox", { name: field });
    await act(async () => {
      await user.clear(input);
      await user.type(input, `${value}{Enter}`);
    });
  }

  it("saves a website typed without its scheme and shows the saved row", async () => {
    await edit("Acme", "colWebsite", "acme.example.com");
    expect(patch).toHaveBeenCalledExactlyOnceWith("/api/enterprises/1", {
      website: "https://acme.example.com",
    });
    expect(row("Acme").textContent).toContain("acme.example.com");
  });

  it("keeps the editor open on an invalid priority without saving", async () => {
    await edit("Acme", "priorityLabel", "0");
    expect(patch).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith("mustBePositiveWholeNumber", "priorityLabel");
    expect(getByRole(row("Acme"), "textbox", { name: "priorityLabel" })).toBeTruthy();
  });

  it("keeps the saved value when the API refuses the change", async () => {
    patch.mockRejectedValue(new Error("refused"));
    await edit("Acme", "priorityLabel", "4");
    expect(toastError).toHaveBeenCalledWith(expect.any(String), "Acme");
    await act(async () => userEvent.setup().keyboard("{Escape}"));
    expect(
      getByRole(row("Acme"), "button", { name: "editScheduleFieldAria priorityLabel: 1" }),
    ).toBeTruthy();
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
      user.click(getAllByRole(container, "button", { name: "newEnterprise" })[0]),
    );
    await act(async () => user.type(getByRole(document.body, "textbox", { name: "name" }), "Acme"));
    await act(async () =>
      user.click(getByRole(document.body, "button", { name: "createEnterprise" })),
    );
    expect(post).toHaveBeenCalledWith(
      "/api/enterprises",
      expect.objectContaining({ name: "Acme", kind: "sponsor", visibility: "hidden" }),
    );
  });
});
