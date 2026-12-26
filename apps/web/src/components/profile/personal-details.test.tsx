import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const session = vi.hoisted(() => ({
  me: null as unknown,
  refresh: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/session", () => ({ useSessionContext: () => session }));
vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  api: { get: vi.fn(), patch: vi.fn() },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/i18n", () => ({
  languageName: (lang: string) => lang,
  pickText: (text: Record<string, string> | null) => text?.en ?? "",
  useLocale: () => ({ language: "en", t: (key: string) => key }),
}));
vi.mock("@/hooks/use-unsaved-changes-guard", () => ({ useUnsavedChangesGuard: () => {} }));
vi.mock("@/hooks/use-shirt-sizes", () => ({
  useShirtSizes: () => ({ sizes: ["M"], loading: false, error: null, reload: () => {} }),
}));
vi.mock("@/hooks/use-food-intolerances", () => ({
  useFoodIntolerances: () => ({
    intolerances: [{ id: 3, label: { en: "Gluten" }, description: null }],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));
vi.mock("@/components/common/multi-select", () => ({
  MultiSelect: ({
    value,
    onChange,
    disabled,
  }: {
    value: string[];
    onChange: (value: string[]) => void;
    disabled?: boolean;
  }) => (
    <button
      type="button"
      data-testid="intolerances"
      data-value={value.join(",")}
      disabled={disabled}
      onClick={() => onChange([])}
    >
      clear
    </button>
  ),
}));
vi.mock("@/components/common/contextual-save-bar", () => ({
  ContextualSaveBar: () => <button type="submit">save</button>,
}));

import { api } from "@/lib/api";
import { PersonalDetails } from "./personal-details";

const baseMe = {
  id: 7,
  name: "Ana",
  surname: "Pérez",
  language: "en",
  shirtSize: "M",
  foodIntolerances: [3],
  foodIntoleranceNotes: "No nuts",
  dietaryConfirmedAt: "2026-10-01T00:00:00.000Z",
  profileLocked: false,
  dietaryLocked: false,
  isSponsorRep: false,
  capabilities: [],
  roles: [],
};

describe("My profile dietary answer (#933)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    session.me = { ...baseMe };
    vi.mocked(api.patch).mockResolvedValue({});
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.clearAllMocks();
  });

  async function render() {
    await act(async () => root.render(<PersonalDetails onDirtyChange={() => {}} />));
  }

  const box = () => container.querySelector('button[role="checkbox"]') as HTMLButtonElement;
  const notes = () => container.querySelector("textarea") as HTMLTextAreaElement;
  const picker = () => container.querySelector('[data-testid="intolerances"]') as HTMLElement;
  const save = () =>
    [...container.querySelectorAll("button")].find((b) => b.textContent === "save") as HTMLElement;

  it("refuses a ticked box with nothing chosen, and records none once unticked", async () => {
    const user = userEvent.setup();
    await render();
    await act(async () => user.click(picker()));
    await act(async () => user.clear(notes()));
    await act(async () => user.click(save()));
    expect(container.textContent).toContain("dietaryAnswerRequired");
    expect(api.patch).not.toHaveBeenCalled();

    await act(async () => user.click(box()));
    await act(async () => user.click(save()));
    expect(api.patch).toHaveBeenCalledWith(
      "/api/me",
      expect.objectContaining({ foodIntolerances: [], foodIntoleranceNotes: null }),
    );
  });

  it("keeps dietary data editable after acceptance until a first answer locks it (H7)", async () => {
    session.me = { ...baseMe, profileLocked: true, dietaryLocked: false };
    await render();
    expect(box().disabled).toBe(false);
    expect(notes().disabled).toBe(false);
  });

  it("locks the recorded dietary data for the participant (H7)", async () => {
    session.me = { ...baseMe, profileLocked: true, dietaryLocked: true };
    await render();
    expect(box().disabled).toBe(true);
    expect(notes().disabled).toBe(true);
  });

  it("sends the language only when it was changed here, not the one from before the menu (H50)", async () => {
    const user = userEvent.setup();
    await render();
    session.me = { ...baseMe, language: "gl" };
    await render();
    const name = container.querySelector<HTMLInputElement>('input[autocomplete="given-name"]');
    await act(async () => user.type(name as HTMLInputElement, " María"));
    await act(async () => user.click(save()));
    expect(api.patch).toHaveBeenCalledTimes(1);
    const [, sent] = vi.mocked(api.patch).mock.calls[0] ?? [];
    expect(sent).toMatchObject({ name: "Ana María" });
    expect(sent).not.toHaveProperty("language");
  });

  it("keeps the details while the box is unticked", async () => {
    const user = userEvent.setup();
    await render();
    await act(async () => user.click(box()));
    expect(picker()).toBeNull();
    expect(notes()).toBeNull();

    await act(async () => user.click(box()));
    expect(picker().dataset.value).toBe("3");
    expect(notes().value).toBe("No nuts");
  });
});
