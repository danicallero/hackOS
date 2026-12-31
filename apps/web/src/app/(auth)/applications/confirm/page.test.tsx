import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ConfirmSpotPage from "./page";

const state = vi.hoisted(() => ({
  currentUserId: 42 as number | null,
  sessionStatus: "authenticated" as "authenticated" | "unauthenticated",
  push: vi.fn(),
  replace: vi.fn(),
  actionState: "done" as "done" | "ready",
  linkStatus: "other" as "other" | "confirmed" | "declined" | "expired",
  pending: false,
  open: ["networking", "share"],
  requestError: null as Error | null,
  submit: vi.fn(),
  refresh: vi.fn(async () => {}),
  signOut: vi.fn(async () => ({ error: null })),
}));
const router = { push: state.push, replace: state.replace };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams("token=confirmation"),
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key }),
}));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({
    me: state.currentUserId == null ? null : { id: state.currentUserId },
    status: state.sessionStatus,
    refresh: state.refresh,
  }),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: {
    post: async () => {
      if (state.requestError) throw state.requestError;
      return { status: state.linkStatus };
    },
  },
}));
vi.mock("@/lib/onboarding", () => ({
  ONBOARDING_PATH: "/onboarding",
  readOnboarding: async () => ({}),
  offersShare: () => state.open.includes("share"),
  openSteps: () => state.open.map((step) => ({ step })),
  forPerson: (value: unknown) => value,
  hasPendingOnboarding: () => state.pending,
}));
vi.mock("@/lib/auth-client", () => ({ signOut: state.signOut }));
vi.mock("@/hooks/use-email-link-token", () => ({ useEmailLinkToken: () => "confirmation" }));
vi.mock("../lib", () => ({
  isConfirmExpiredError: () => false,
  useTokenAction: () => ({
    state: state.actionState,
    result: {
      user_id: 42,
      status: "confirmed",
      already_confirmed: false,
      ticket_token: "door-code",
      holder_name: "Ada Lovelace",
      masked_email: "a***@example.org",
      wallet_token: "scoped-token",
      wallet_token_expires_at: "2026-10-07T18:00:00Z",
    },
    errorMsg: "",
    linkInvalid: false,
    retry: state.submit,
  }),
}));
vi.mock("@/components/common/qr-code", () => ({
  QrCode: () => <div data-testid="ticket-qr" />,
}));
vi.mock("@/components/onboarding/share-card-preview", () => ({
  ShareCardPreview: () => <div data-testid="share-preview" />,
}));
vi.mock("@/components/common/wallet-buttons", () => ({
  WalletButtons: () => <div data-testid="wallet-buttons" />,
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe("acceptance confirmation", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    state.currentUserId = 42;
    state.sessionStatus = "authenticated";
    state.push.mockClear();
    state.replace.mockClear();
    state.actionState = "done";
    state.linkStatus = "other";
    state.pending = false;
    state.open = ["networking", "share"];
    state.requestError = null;
    sessionStorage.clear();
    state.submit.mockClear();
    state.refresh.mockClear();
    state.signOut.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("keeps the holder signed in and opens the onboarding journey", async () => {
    await act(async () => root.render(<ConfirmSpotPage />));
    expect(state.signOut).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Ada Lovelace");
    expect(container.querySelector('[data-testid="ticket-qr"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="wallet-buttons"]')).not.toBeNull();
    // H15: what is left for this person, before the ticket.
    expect(container.querySelector('[data-testid="share-preview"]')).not.toBeNull();
    const text = container.textContent ?? "";
    expect(text).toContain("confirmReasonProfile");
    expect(text).toContain("confirmReasonShare");
    expect(text).not.toContain("confirmReasonFood");
    expect(text.indexOf("onboardingStart")).toBeLessThan(text.indexOf("walletAddTicket"));
    await act(async () => {
      [...container.querySelectorAll("button")]
        .find((button) => button.textContent === "onboardingStart")
        ?.click();
    });
    expect(state.push).toHaveBeenCalledWith("/onboarding");
    expect(state.signOut).not.toHaveBeenCalled();
  });

  it("shows only the ticket when nothing is left to do", async () => {
    state.open = [];
    await act(async () => root.render(<ConfirmSpotPage />));
    expect(container.textContent).not.toContain("onboardingStart");
    expect(container.querySelector('[data-testid="ticket-qr"]')).not.toBeNull();
  });

  it.each([
    [true, "/onboarding?next=%2Fsettings%2Fprofile%3Ftab%3Dwallet"],
    [false, "/settings/profile?tab=wallet"],
  ])("routes a consumed confirmation according to pending onboarding (%s)", async (pending, destination) => {
    state.actionState = "ready";
    state.linkStatus = "confirmed";
    state.pending = pending;
    await act(async () => root.render(<ConfirmSpotPage />));
    expect(state.replace).toHaveBeenCalledWith(destination);
  });

  it.each(["declined", "expired"] as const)("explains an unavailable %s spot", async (status) => {
    state.actionState = "ready";
    state.linkStatus = status;
    await act(async () => root.render(<ConfirmSpotPage />));
    expect(container.textContent).toContain(
      status === "declined" ? "confirmationDeclinedDesc" : "confirmationExpiredDesc",
    );
    expect(state.replace).not.toHaveBeenCalled();
  });

  it.each([
    [403, false],
    [500, true],
  ] as const)("offers retry for status %s only when useful", async (status, canRetry) => {
    const { ApiError } = await import("@/lib/api");
    state.actionState = "ready";
    state.requestError = new ApiError(status, "error", "Failure");
    await act(async () => root.render(<ConfirmSpotPage />));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(
      [...container.querySelectorAll("button")].some((button) => button.textContent === "retry"),
    ).toBe(canRetry);
  });

  it("keeps an unused link on the confirmation action", async () => {
    state.actionState = "ready";
    await act(async () => root.render(<ConfirmSpotPage />));
    expect(state.replace).not.toHaveBeenCalled();
    expect(container.textContent).toContain("confirmPlace");
  });

  it("confirms on return when sign-in was started to confirm", async () => {
    state.actionState = "ready";
    state.currentUserId = null;
    state.sessionStatus = "unauthenticated";
    await act(async () => root.render(<ConfirmSpotPage />));
    const link = container.querySelector<HTMLAnchorElement>('a[href^="/login"]');
    link?.addEventListener("click", (event) => event.preventDefault());
    await act(async () => link?.click());
    act(() => root.unmount());
    root = createRoot(container);
    state.currentUserId = 42;
    state.sessionStatus = "authenticated";
    await act(async () => root.render(<ConfirmSpotPage />));
    expect(state.submit).toHaveBeenCalledOnce();
  });

  it("waits for the button when already signed in", async () => {
    state.actionState = "ready";
    await act(async () => root.render(<ConfirmSpotPage />));
    expect(state.submit).not.toHaveBeenCalled();
  });

  it.each([
    "confirmed",
    "declined",
    "expired",
  ] as const)("does not confirm a %s spot after sign-in", async (status) => {
    state.actionState = "ready";
    state.linkStatus = status;
    sessionStorage.setItem("confirmation-link-token", "confirmation");
    sessionStorage.setItem("confirmation-link-intent", "true");
    await act(async () => root.render(<ConfirmSpotPage />));
    expect(state.submit).not.toHaveBeenCalled();
  });

  it("closes a different account's session", async () => {
    state.currentUserId = 7;
    await act(async () => root.render(<ConfirmSpotPage />));
    expect(state.signOut).toHaveBeenCalledOnce();
  });

  it("sends a signed-out visitor to sign in before confirming", async () => {
    state.currentUserId = null;
    state.sessionStatus = "unauthenticated";
    await act(async () => root.render(<ConfirmSpotPage />));
    expect(
      container.querySelector('a[href="/login?next=%2Fapplications%2Fconfirm"]'),
    ).not.toBeNull();
    expect(container.querySelector('[data-testid="ticket-qr"]')).toBeNull();
    expect(state.signOut).not.toHaveBeenCalled();
  });
});
