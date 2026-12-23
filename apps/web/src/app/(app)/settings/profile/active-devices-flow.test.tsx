import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const calls = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { get: calls.get, post: calls.post } };
});
vi.mock("@/lib/auth-client", () => ({
  authClient: { getSession: async () => ({ data: { session: { token: "here" } } }) },
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, vars?: Record<string, string>) =>
      vars ? `${key}: ${Object.values(vars).join(" ")}` : key,
    language: "en",
  }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { ApiError } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import { ActiveDevices, failureReason } from "./active-devices";

const SESSIONS = [
  { token: "here", userAgent: null, updatedAt: "2026-11-18T10:00:00Z" },
  { token: "phone", userAgent: null, updatedAt: "2026-11-17T10:00:00Z" },
];

let root: Root;
let container: HTMLDivElement;

async function render() {
  await act(async () => {
    root.render(<ActiveDevices />);
  });
}

function click(element: Element | null | undefined) {
  if (!element) throw new Error("missing element");
  return act(async () => {
    (element as HTMLElement).click();
  });
}

const byText = (text: string) =>
  [...document.body.querySelectorAll("button")].find((b) => b.textContent === text);

beforeEach(() => {
  resetServerStateForTests();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  calls.get.mockReset();
  calls.post.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
});

describe("Active devices (H28)", () => {
  it("states why the list failed and offers no retry when retrying cannot help", async () => {
    calls.get.mockRejectedValue(new ApiError(403, "SESSION_NOT_FRESH", "Session is not fresh"));
    await render();
    expect(document.body.textContent).toContain(
      "couldNotLoadDevicesBecause: apiError_session_not_fresh",
    );
    expect(byText("retry")).toBeUndefined();
  });

  it("names the cause in the reader's language, never the server's message", () => {
    const t = (key: string) => key;
    expect(failureReason(new ApiError(401, "UNAUTHORIZED", "Unauthorized"), t)).toBe(
      "apiErrorSessionExpired",
    );
    expect(failureReason(new ApiError(429, "unknown", "Too many requests"), t)).toBe(
      "apiErrorRateLimited",
    );
    expect(failureReason(new TypeError("Failed to fetch"), t)).toBe("apiErrorNetwork");
    expect(failureReason(new ApiError(403, "SOMETHING_RARE", "Something rare happened"), t)).toBe(
      "apiErrorForbidden",
    );
  });

  it("offers a retry when the server failed", async () => {
    calls.get.mockRejectedValue(new ApiError(503, "unknown", "Unavailable"));
    await render();
    expect(byText("retry")).toBeDefined();
  });

  it("lists the devices as page rows, not inside a boxed card", async () => {
    calls.get.mockResolvedValue(SESSIONS);
    await render();
    const list = document.body.querySelector("ul");
    expect(list?.children.length).toBe(SESSIONS.length);
    expect(list?.className).not.toContain("border ");
    expect(list?.className).not.toContain("rounded-surface");
  });

  it("asks a stale session for the password, then signs the device out", async () => {
    calls.get.mockResolvedValue(SESSIONS);
    calls.post
      .mockRejectedValueOnce(
        new ApiError(400, "bad_request", "", { code: "session_revoke_reauthentication_required" }),
      )
      .mockResolvedValueOnce({ status: true });
    await render();
    await click(document.body.querySelector('button[aria-label^="signOutDevice"]'));
    expect(calls.post).toHaveBeenLastCalledWith("/api/auth/revoke-session", { token: "phone" });

    const input = document.body.querySelector<HTMLInputElement>("#revoke-session-password");
    expect(input).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "secret-pass");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(byText("signOut"));
    expect(calls.post).toHaveBeenLastCalledWith("/api/auth/revoke-session", {
      token: "phone",
      password: "secret-pass",
    });
    expect(calls.get).toHaveBeenCalledTimes(2);
  });
});

it("reuses the settled read across a screen remount (#1503)", async () => {
  calls.get.mockResolvedValue(SESSIONS);
  await render();
  act(() => root.unmount());
  root = createRoot(container);
  await render();
  expect(calls.get).toHaveBeenCalledTimes(1);
});
