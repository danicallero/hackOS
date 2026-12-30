import userEvent from "@testing-library/user-event";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { Challenge } from "@/lib/challenges";
import { toast } from "@/lib/toast";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { setupReactRoot } from "@/test/react-root";
import { ChallengeProperties } from "./challenge-properties";

vi.mock("@/lib/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: {
    get: vi.fn().mockResolvedValue({ available: false }),
    patch: vi.fn().mockResolvedValue({}),
  },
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

const titleI18n = { en: "Open data", es: "Datos abiertos", gl: "Datos abertos" };
const challenge = {
  id: 5,
  title: titleI18n,
  title_i18n: titleI18n,
  visibility: "visible",
} as unknown as Challenge;

describe("Challenge title (H44)", () => {
  const dom = setupReactRoot();
  const user = userEvent.setup();
  const render = (canAdmin: boolean) =>
    act(async () =>
      dom.root.render(
        <ChallengeProperties
          challenge={challenge}
          canAdmin={canAdmin}
          canOpenQueue={false}
          onSaved={() => {}}
        />,
      ),
    );
  const field = () => document.querySelector<HTMLInputElement>("dl form input")!;
  const save = () =>
    act(async () => user.click(dom.container.querySelector("button[aria-label='saveChanges']")!));
  async function openEditor() {
    await render(true);
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label^='titleLabel']")!),
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    stubRadixPointerMethods();
  });

  it("saves one language, keeps the others and undoes to all of them", async () => {
    await openEditor();
    await act(async () => user.clear(field()));
    await act(async () => user.type(field(), "Public data"));
    await save();
    expect(api.patch).toHaveBeenLastCalledWith("/api/challenges/5", {
      titleI18n: { ...titleI18n, en: "Public data" },
    });
    expect(field()).toBeNull();
    await act(async () => vi.mocked(toast.success).mock.calls[0][1]?.undo?.());
    expect(api.patch).toHaveBeenLastCalledWith("/api/challenges/5", { titleI18n });
  });

  it("does not save a title that is blank in every language", async () => {
    const blank = { en: "Open data", es: "", gl: "" };
    await act(async () =>
      dom.root.render(
        <ChallengeProperties
          challenge={{ ...challenge, title: blank, title_i18n: blank } as Challenge}
          canAdmin
          canOpenQueue={false}
          onSaved={() => {}}
        />,
      ),
    );
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label^='titleLabel']")!),
    );
    await act(async () => user.clear(field()));
    await save();
    expect(api.patch).not.toHaveBeenCalled();
    expect(dom.container.querySelector("[role='alert']")?.textContent).toBe("fieldRequired");
  });

  it("keeps the editor open when Escape only closes the language menu", async () => {
    await openEditor();
    await act(async () =>
      user.click(dom.container.querySelector("form button[aria-haspopup='menu']")!),
    );
    expect(document.querySelector("[role='menu']")).not.toBeNull();
    await act(async () => user.keyboard("{Escape}"));
    expect(document.querySelector("[role='menu']")).toBeNull();
    expect(field()).not.toBeNull();
    await act(async () => field().focus());
    await act(async () => user.keyboard("{Escape}"));
    expect(field()).toBeNull();
  });

  it("is frozen for the company once published", async () => {
    await render(false);
    expect(dom.container.querySelector("button[aria-label^='titleLabel']")).toBeNull();
    expect(dom.container.textContent).toContain("Open data");
  });
});

describe("What the queue of a challenge decides (H39, H46)", () => {
  const dom = setupReactRoot();
  const render = (canOpenQueue: boolean) =>
    act(async () =>
      dom.root.render(
        <ChallengeProperties
          challenge={{
            ...challenge,
            presentation_seconds: 450,
            preparation_seconds: 60,
            max_in_waiting_area: 3,
            queue: { id: 8, name: "Harbour", shared: false },
          }}
          canAdmin
          canOpenQueue={canOpenQueue}
          onSaved={() => {}}
        />,
      ),
    );
  const row = (label: string) =>
    [...dom.container.querySelectorAll("dt")].find((term) => term.textContent?.startsWith(label))
      ?.nextElementSibling;

  it("is shown here and changed on the queue", async () => {
    await render(true);
    expect(row("waitingRoomCapacity")?.textContent).toBe("3");
    for (const label of ["presentationTime", "preparationTime", "waitingRoomCapacity"])
      expect(row(label)?.querySelector("button, input"), label).toBeNull();
    expect(row("columnQueue")?.querySelector("a")?.getAttribute("href")).toBe("/queue/queues/8");
    await render(false);
    expect(row("columnQueue")?.textContent).toBe("Harbour");
    expect(row("columnQueue")?.querySelector("a")).toBeNull();
  });
});
