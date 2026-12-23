import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { UniversitiesManager } from "./universities-manager";

// H12

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/i18n", async (importOriginal) => {
  const locale = { t: (key: string) => key, language: "en" };
  return { ...(await importOriginal<typeof import("@/lib/i18n")>()), useLocale: () => locale };
});
vi.mock("@/lib/use-event-source", () => ({ useEventSource: () => ({ connected: true }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/libraries",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

let container: HTMLDivElement;
let root: Root;

const nameCell = (name: string) =>
  [...container.querySelectorAll<HTMLElement>("tbody button")].find((b) => b.textContent === name);

async function rename(from: string, to: string) {
  const user = userEvent.setup();
  await act(async () => user.click(nameCell(from) as HTMLElement));
  const field = container.querySelector("textarea") as HTMLTextAreaElement;
  await act(async () => user.clear(field));
  await act(async () => user.type(field, `${to}{Enter}`));
}

beforeEach(async () => {
  resetServerStateForTests();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.mocked(api.get).mockResolvedValue({
    universities: [
      { id: 3, name: "Alpha", usage: 2 },
      { id: 4, name: "Gamma", usage: 9 },
    ],
  });
  vi.mocked(api.patch).mockResolvedValue({});
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<UniversitiesManager />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("adding a university", () => {
  it("posts the trimmed name and reloads the directory", async () => {
    vi.mocked(api.post).mockResolvedValue({});
    const user = userEvent.setup();
    const add = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("addUniversity"),
    );
    await act(async () => user.click(add as HTMLElement));
    await act(async () =>
      user.type(document.querySelector('input[name="name"]') as HTMLElement, "  Beta {Enter}"),
    );
    expect(api.post).toHaveBeenCalledWith("/api/universities", { name: "Beta" });
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});

describe("renaming a university in its row", () => {
  it("saves the trimmed name and shows it without a reload", async () => {
    await rename("Alpha", "  Alpha   One ");
    expect(api.patch).toHaveBeenCalledWith("/api/universities/3", { name: "Alpha One" });
    expect(nameCell("Alpha One")).toBeDefined();
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("does not save an empty name", async () => {
    await rename("Alpha", "");
    expect(api.patch).not.toHaveBeenCalled();
    const field = container.querySelector("textarea");
    expect(field?.getAttribute("aria-invalid")).toBe("true");
    const reason = field?.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(reason)?.textContent).toBe("fieldRequired");
  });

  it("keeps the editor open when the server refuses the name", async () => {
    vi.mocked(api.patch).mockRejectedValue(new Error("taken"));
    await rename("Alpha", "Beta");
    expect(toast.error).toHaveBeenCalledWith("couldNotSaveUniversity", "toastSaveUniversity");
    expect(container.querySelector("textarea")?.value).toBe("Beta");
    await act(async () => userEvent.keyboard("{Escape}"));
    expect(nameCell("Alpha")).toBeDefined();
  });
});

describe("merging universities", () => {
  const button = (scope: ParentNode, name: string) =>
    [...scope.querySelectorAll("button")].find((b) => b.textContent === name) as HTMLElement;

  it("merges the picked rows into the most used one and clears the selection", async () => {
    vi.mocked(api.post).mockResolvedValue({});
    const user = userEvent.setup();
    for (const box of container.querySelectorAll<HTMLElement>("tbody [role=checkbox]"))
      await act(async () => user.click(box));
    await act(async () => user.click(button(container, "mergeAction")));
    const dialog = document.querySelector("[role=alertdialog]") as HTMLElement;
    await act(async () => user.click(button(dialog, "mergeAction")));
    expect(api.post).toHaveBeenCalledWith("/api/universities/4/merge", { sourceIds: [3] });
    expect(container.querySelector("[data-selection-bar]")).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});
