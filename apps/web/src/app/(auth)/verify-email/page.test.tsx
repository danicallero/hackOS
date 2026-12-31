import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import VerifyEmailPage from "./page";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  query: "",
  me: null as { email: string; emailVerified: boolean } | null,
}));
const router = { push: vi.fn(), replace: mocks.replace };
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mocks.query),
  useRouter: () => router,
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { post: mocks.post },
}));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({ me: mocks.me, refresh: mocks.refresh }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.post.mockResolvedValue({});
  mocks.refresh.mockResolvedValue(undefined);
  mocks.me = { email: "test@example.com", emailVerified: false };
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));
const render = (query: string) => {
  mocks.query = query;
  return act(async () => root.render(<VerifyEmailPage />));
};

it("does not send a second verification email on arrival (H1)", async () => {
  await render("pending=1");
  expect(mocks.post).not.toHaveBeenCalled();
  expect(container.querySelector("button")?.disabled).toBe(true);
});

it("goes on by itself once the session reads the address as verified (H9)", async () => {
  mocks.refresh.mockImplementation(async () => {
    mocks.me = { email: "test@example.com", emailVerified: true };
  });
  await render("verified=1&next=%2Fonboarding");
  expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/onboarding");
});

it("offers the way on when the address was verified without a session", async () => {
  mocks.me = null;
  await render("verified=1&next=%2Fonboarding");
  expect(mocks.replace).not.toHaveBeenCalled();
  expect(container.querySelector("a")?.getAttribute("href")).toBe("/onboarding");
});

it("explains a failed link instead of going on (H2)", async () => {
  mocks.me = { email: "test@example.com", emailVerified: true };
  await render("verified=1&next=%2Fonboarding&error=TOKEN_EXPIRED");
  expect(mocks.replace).not.toHaveBeenCalled();
  expect(container.textContent).toContain("verifyLinkExpiredTitle");
});
