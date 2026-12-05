import { RequestTimeoutError } from "@hackos/shared/request-timeout";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
const refresh = vi.fn();
const session = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/session", () => ({ useSessionContext: () => session.value }));
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t: (key: string) => key }),
}));
vi.mock("@/components/onboarding/onboarding-entry", () => ({ OnboardingEntry: () => null }));
vi.mock("@/components/layout/pending-removal-screen", () => ({ PendingRemovalScreen: () => null }));

import { ApiError } from "@/lib/api";
import { AuthGuard } from "./auth-guard";

describe("AuthGuard when the profile cannot load (#1367)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    replace.mockReset();
    refresh.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = (error: Error | null) => {
    session.value = { me: null, status: "unauthenticated", error, refresh };
    act(() => root.render(<AuthGuard>content</AuthGuard>));
  };

  it.each([
    ["a timeout", new RequestTimeoutError(), "apiError_client_read_timeout"],
    ["a server fault", new ApiError(503, "unavailable", "down"), "apiErrorServer"],
  ])("shows %s with Retry instead of redirecting", (_name, error, copy) => {
    render(error);
    expect(container.textContent).toContain(copy);
    expect(replace).not.toHaveBeenCalled();
    act(() => container.querySelector("button")?.click());
    expect(refresh).toHaveBeenCalled();
  });

  it.each([
    ["no session", null],
    ["a refusal", new ApiError(403, "forbidden", "no")],
  ])("still sends %s to sign-in", (_name, error) => {
    render(error);
    expect(replace).toHaveBeenCalledWith(expect.stringContaining("/login"));
    expect(container.querySelector("button")).toBeNull();
  });
});
