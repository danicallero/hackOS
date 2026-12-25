import userEvent from "@testing-library/user-event";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { setupReactRoot } from "@/test/react-root";
import { CreateProjectPanel } from "./create-project-panel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("@/hooks/use-server-resource", () => ({
  useServerResource: () => ({ data: null, error: null, loading: false, reload: vi.fn() }),
}));
vi.mock("@/hooks/use-unsaved-changes-guard", () => ({
  useUnsavedChangesGuard: () => {},
  confirmDiscardUnsavedChanges: async () => true,
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

describe("Create a project for a team (H16)", () => {
  const dom = setupReactRoot();

  it("asks for the name beside its field and sends nothing", async () => {
    stubRadixPointerMethods();
    const user = userEvent.setup();
    await act(async () => dom.root.render(<CreateProjectPanel open onOpenChange={vi.fn()} />));
    const name = document.querySelector<HTMLInputElement>("#staff-project-name")!;
    await act(async () => user.type(name, "   {Enter}"));
    expect(document.getElementById("staff-project-name-error")?.textContent).toBe("fieldRequired");
    expect(name.getAttribute("aria-describedby")).toBe("staff-project-name-error");
    expect(document.activeElement).toBe(name);
    expect(api.post).not.toHaveBeenCalled();
  });
});
