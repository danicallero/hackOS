// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "./page";

const state = vi.hoisted(() => ({ query: "", get: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(state.query),
}));
vi.mock("@/lib/api", () => ({ api: { get: state.get } }));
vi.mock("@/lib/auth-client", () => ({ signIn: { email: vi.fn() } }));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({ status: "unauthenticated", refresh: vi.fn() }),
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/components/common/page-title", () => ({ PageTitle: () => null }));

describe("login from an invite (H9, H10)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    state.get.mockReset();
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  const createHref = () =>
    [...container.querySelectorAll("a")]
      .find((link) => link.textContent === "createAccount")
      ?.getAttribute("href");

  it("names the company and creates the account through the same claim", async () => {
    const claim = "/claim-account?token=abc";
    state.query = `next=${encodeURIComponent(claim)}`;
    state.get.mockResolvedValue({ enterpriseName: "ACME", expired: false });
    await act(async () => root.render(<LoginPage />));
    expect(state.get).toHaveBeenCalledWith("/api/invites/lookup", { query: { token: "abc" } });
    expect(container.textContent).toContain("inviteLinkAddsEnterprise");
    expect(createHref()).toBe(claim);
  });

  it("goes to the public sign-up otherwise", async () => {
    state.query = "next=%2Fevent";
    await act(async () => root.render(<LoginPage />));
    expect(state.get).not.toHaveBeenCalled();
    expect(createHref()).toBe("/signup?next=%2Fevent");
  });
});
