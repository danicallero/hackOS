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
  useServerResource: () => ({
    data: {
      items: [
        { id: 1, name: "React" },
        { id: 2, name: "Rust" },
      ],
    },
    reload: () => {},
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

it("says what stops a save and a merge, and keeps both reasons in view (H16)", async () => {
  const name = getByRole(host, "textbox", { name: "libraryRename: React" });
  await act(async () => userEvent.clear(name));
  await press("button", "saveLibrary");
  expect(name.getAttribute("aria-invalid")).toBe("true");
  await press("checkbox", "librarySelect: Rust");
  await press("button", "mergeLibraryValues");
  expect(host.textContent).toContain("mergeLibraryTargetMissing");
  expect(name.getAttribute("aria-invalid")).toBe("true");
  expect(api.post).not.toHaveBeenCalled();

  await act(async () => userEvent.type(name, "Preact"));
  expect(name.hasAttribute("aria-invalid")).toBe(false);
  await press("button", "saveLibrary");
  expect(api.post).toHaveBeenCalledWith("/manage", {
    renames: [{ id: 1, name: "Preact" }],
    deleteIds: [],
  });
  expect(queryByRole(host, "alert")).toBeNull();
});
