import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SignUpPage from "./page";

const state = vi.hoisted(() => ({ signUp: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth-client", () => ({
  signIn: { email: vi.fn() },
  signUp: { email: state.signUp },
}));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({ status: "unauthenticated", refresh: vi.fn() }),
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key, language: "en", setLanguage: vi.fn() }),
  LANGS: ["es", "gl", "en"],
  languageName: (language: string) => language,
}));

describe("promotional email at sign-up (H1, H51)", () => {
  const user = userEvent.setup();
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    state.signUp.mockReset().mockResolvedValue({ error: null });
    await act(async () => root.render(<SignUpPage />));
    await fill({
      email: "ada@example.com",
      password: "correct-horse-9",
      confirmPassword: "correct-horse-9",
    });
    await submit();
    await fill({ name: "Ada", surname: "Example" });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  async function fill(values: Record<string, string>) {
    for (const [name, value] of Object.entries(values)) {
      const input = container.querySelector<HTMLInputElement>(`input[name="${name}"]`);
      if (!input) throw new Error(`No field ${name}`);
      // The page remembers the address typed in the previous test.
      await act(async () => user.clear(input));
      await act(async () => user.type(input, value));
    }
  }
  async function submit() {
    const button = container.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!button) throw new Error("No submit button");
    await act(async () => user.click(button));
  }
  const box = () => {
    const found = container.querySelector<HTMLButtonElement>('[role="checkbox"]');
    if (!found) throw new Error("No checkbox");
    return found;
  };

  it("starts empty and is not needed to create the account", async () => {
    expect(box().getAttribute("aria-checked")).toBe("false");
    await submit();
    await vi.waitFor(() =>
      expect(state.signUp).toHaveBeenCalledWith(
        expect.objectContaining({ promotionalMail: false }),
      ),
    );
  });

  it("sends the answer of the person who ticks it", async () => {
    await act(async () => user.click(box()));
    await submit();
    await vi.waitFor(() =>
      expect(state.signUp).toHaveBeenCalledWith(expect.objectContaining({ promotionalMail: true })),
    );
  });
});
