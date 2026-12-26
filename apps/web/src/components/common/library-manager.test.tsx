import { getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { LibraryManager } from "./library-manager";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/hooks/use-unsaved-changes-guard", () => ({ useUnsavedChangesGuard: () => {} }));
vi.mock("@/hooks/use-server-resource", () => ({
  useServerResource: ([key]: string[]) => ({
    data:
      key === "library-duplicates"
        ? [[1, 2]]
        : {
            items: [
              { id: 1, name: "React", usage: 1 },
              { id: 2, name: "Rust", usage: 5 },
            ],
          },
    reload: () => {},
    refresh: () => {},
    mutate: () => {},
  }),
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  vi.spyOn(api, "post").mockResolvedValue({});
  act(() => root.render(<LibraryManager libraryId="stack" managePath="/manage" />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const press = (role: string, name: string) =>
  act(async () => userEvent.click(getByRole(host, role, { name })));

it("says what stops a save and keeps the reason in view (H16)", async () => {
  const name = getByRole(host, "textbox", { name: "libraryRename: React" });
  await act(async () => userEvent.clear(name));
  await press("button", "saveLibrary");
  expect(name.getAttribute("aria-invalid")).toBe("true");
  expect(api.post).not.toHaveBeenCalled();

  await act(async () => userEvent.type(name, "Preact"));
  expect(name.hasAttribute("aria-invalid")).toBe(false);
  await press("button", "saveLibrary");
  expect(api.post).toHaveBeenCalledWith("/manage", {
    renames: [{ id: 1, name: "Preact" }],
  });
  expect(queryByRole(host, "alert")).toBeNull();
});

it("merges the picked values and keeps an unsaved name of the one that stays (H16)", async () => {
  const name = getByRole(host, "textbox", { name: "libraryRename: Rust" });
  await act(async () => userEvent.type(name, "lang"));
  await press("checkbox", "librarySelect: React");
  await press("checkbox", "librarySelect: Rust");
  await press("button", "mergeAction");
  const dialog = getByRole(document.body, "alertdialog");
  await act(async () => userEvent.click(getByRole(dialog, "button", { name: "mergeAction" })));
  expect(api.post).toHaveBeenCalledWith("/manage", { merge: { sourceIds: [1], targetId: 2 } });
  expect((name as HTMLInputElement).value).toBe("Rustlang");
});

it("opens the suggested group and dismisses it for this question (H16)", async () => {
  await press("button", "review");
  const dialog = getByRole(document.body, "alertdialog");
  await act(async () => userEvent.click(getByRole(dialog, "button", { name: "notDuplicates" })));
  expect(api.post).toHaveBeenCalledWith("/manage/duplicates/dismiss", { ids: [1, 2] });
  expect(queryByRole(document.body, "alertdialog")).toBeNull();
});
