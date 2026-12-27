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
let universities: { id: number; name: string; usage: number }[];
let groups: number[][];
const reads = (path: string) =>
  vi.mocked(api.get).mock.calls.filter(([called]) => called === path).length;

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
  universities = [
    { id: 3, name: "Alpha", usage: 2 },
    { id: 4, name: "Gamma", usage: 9 },
  ];
  groups = [];
  vi.mocked(api.get).mockImplementation(async (path) =>
    path.endsWith("/duplicates") ? { groups } : { universities },
  );
  vi.mocked(api.patch).mockResolvedValue({});
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<UniversitiesManager />));
});

const button = (scope: ParentNode, name: string) =>
  [...scope.querySelectorAll("button")].find((b) => b.textContent === name) as HTMLElement;
const dialog = () => document.querySelector("[role=alertdialog]") as HTMLElement;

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
    expect(reads("/api/universities")).toBe(2);
  });
});

describe("renaming a university in its row", () => {
  it("saves the trimmed name and shows it without a reload", async () => {
    await rename("Alpha", "  Alpha   One ");
    expect(api.patch).toHaveBeenCalledWith("/api/universities/3", { name: "Alpha One" });
    expect(nameCell("Alpha One")).toBeDefined();
    expect(reads("/api/universities")).toBe(1);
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
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("couldNotSaveUniversity");
    expect(toast.error).not.toHaveBeenCalled();
    expect(container.querySelector("textarea")?.value).toBe("Beta");
    await act(async () => userEvent.keyboard("{Escape}"));
    expect(nameCell("Alpha")).toBeDefined();
  });
});

describe("merging universities", () => {
  it("merges the picked rows into the most used one and clears the selection", async () => {
    vi.mocked(api.post).mockResolvedValue({});
    const user = userEvent.setup();
    for (const box of container.querySelectorAll<HTMLElement>("tbody [role=checkbox]"))
      await act(async () => user.click(box));
    await act(async () => user.click(button(container, "mergeAction")));
    await act(async () => user.click(button(dialog(), "mergeAction")));
    expect(api.post).toHaveBeenCalledWith("/api/universities/4/merge", { sourceIds: [3] });
    expect(container.querySelector("[data-selection-bar]")).toBeNull();
    expect(reads("/api/universities")).toBe(2);
  });
});

describe("reviewing suggested duplicates", () => {
  const press = (scope: ParentNode, name: string) =>
    act(async () => userEvent.click(button(scope, name)));
  const suggest = async (next: number[][]) => {
    universities = [...universities, { id: 5, name: "Alfa", usage: 1 }];
    groups = next;
    act(() => root.unmount());
    resetServerStateForTests();
    root = createRoot(container);
    await act(async () => root.render(<UniversitiesManager />));
  };

  it("shows nothing when no value looks repeated", () => {
    expect(container.textContent).not.toContain("possibleDuplicates");
  });

  it("merges one group, goes on to the next one and dismisses it", async () => {
    await suggest([
      [3, 5],
      [4, 5],
      [3, 4],
    ]);
    vi.mocked(api.post).mockImplementation(async (path) => {
      if (path.endsWith("/merge")) universities = universities.filter(({ id }) => id !== 5);
      groups = path.endsWith("/merge") ? [[3, 4]] : [];
      return {};
    });
    await press(container, "review");
    await press(dialog(), "mergeAction");
    expect(api.post).toHaveBeenCalledWith("/api/universities/3/merge", { sourceIds: [5] });
    expect(dialog().textContent).toContain("Gamma");
    await press(dialog(), "notDuplicates");
    expect(api.post).toHaveBeenLastCalledWith("/api/universities/duplicates/dismiss", {
      ids: [3, 4],
    });
    expect(dialog()).toBeNull();
    expect(container.textContent).not.toContain("possibleDuplicates");
  });

  it("looks again after a rename", async () => {
    const before = reads("/api/universities/duplicates");
    await rename("Alpha", "Gama");
    expect(reads("/api/universities/duplicates")).toBe(before + 1);
  });

  it("does not suggest a group whose other values are gone", async () => {
    await suggest([[3, 99]]);
    expect(container.textContent).not.toContain("possibleDuplicates");
  });
});
