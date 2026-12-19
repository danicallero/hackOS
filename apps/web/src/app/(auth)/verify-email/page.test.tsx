import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import VerifyEmailPage from "./page";

const post = vi.fn().mockResolvedValue({});
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("pending=1"),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { post: (...args: unknown[]) => post(...args) },
}));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({
    me: { email: "test@example.com", emailVerified: false },
    refresh: vi.fn(),
  }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

it("does not send a second verification email on arrival (H1)", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<VerifyEmailPage />));
  expect(post).not.toHaveBeenCalled();
  expect(container.querySelector("button")?.disabled).toBe(true);
  act(() => root.unmount());
});
