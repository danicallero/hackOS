// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ResetPasswordPage from "./page";

const resetPassword = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("token=abc"),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { resetPassword } }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn() } }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<ResetPasswordPage />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

async function submit() {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    for (const input of container.querySelectorAll("input")) {
      setValue?.call(input, "correct-horse-battery-9A!");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  await act(async () => {
    container.querySelector("form")?.requestSubmit();
  });
}

describe("reset password errors (H5)", () => {
  it("blames the link only when the token is rejected", async () => {
    resetPassword.mockResolvedValue({ error: { code: "INVALID_TOKEN", status: 400 } });
    await submit();
    expect(container.textContent).toContain("resetLinkInvalid");
  });

  it("reports any other failure as a password change failure", async () => {
    resetPassword.mockResolvedValue({ error: { status: 500 } });
    await submit();
    expect(container.textContent).toContain("couldNotChangePassword");
    expect(container.textContent).not.toContain("resetLinkInvalid");
  });
});
