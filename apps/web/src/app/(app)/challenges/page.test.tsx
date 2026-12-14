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

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
const stream = vi.hoisted(() => ({ onEvent: undefined as undefined | ((e: unknown) => void) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/challenges",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/i18n", () => {
  const value = { t: (key: string) => key, language: "en" };
  return {
    LOCALE_CODES: { es: "es-ES", gl: "gl-ES", en: "en-GB" },
    useLocale: () => value,
  };
});
vi.mock("@/lib/session", () => ({
  // A queue admin: sees every challenge, without the sponsor page settings (H71).
  useSessionContext: () => ({
    canAny: (...capabilities: string[]) => capabilities.includes("queue:admin"),
    me: { isSponsorRep: false },
  }),
}));
vi.mock("@/hooks/use-event-source", () => ({
  useEventSource: (_scope: string, opts: { enabled?: boolean; onEvent: (e: unknown) => void }) => {
    if (opts.enabled !== false) stream.onEvent = opts.onEvent;
    return { connected: true };
  },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      message: string,
    ) {
      super(message);
    }
  },
  isNotFoundError: (err: unknown) => (err as { status?: number })?.status === 404,
  api: { get: vi.fn(), post: vi.fn() },
}));

import { ApiError, api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import ChallengesPage from "./page";

const challenge = (id: number) => ({
  id,
  title: `Challenge ${id}`,
  description: "",
  criteria: "",
  visibility: "visible",
  available_from: null,
  enterprise_name: "Example",
  enterprise_id: 1,
});

/** The challenge list reads in order; the company list is always available. */
const list = vi.fn();

describe("ChallengesPage background refresh (#1012)", () => {
  let container: HTMLDivElement;
  let root: Root;

  async function render() {
    await act(async () => {
      root.render(<ChallengesPage />);
    });
  }
  async function refresh() {
    // A server event schedules a debounced refetch of the list.
    const before = vi.mocked(api.get).mock.calls.length;
    await act(async () => {
      stream.onEvent?.({});
      await vi.waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(before));
    });
  }

  beforeEach(() => {
    resetServerStateForTests();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    list.mockReset();
    vi.mocked(api.get).mockImplementation((path: string) =>
      path === "/api/enterprises" ? Promise.resolve({ enterprises: [] }) : list(),
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.mocked(api.get).mockReset();
  });

  it("keeps the list and selection and marks it stale when a refresh gets a 429", async () => {
    list.mockResolvedValueOnce({ challenges: [challenge(1), challenge(2)] });
    await render();
    expect(container.textContent).toContain("Challenge 1");

    const boxes = container.querySelectorAll<HTMLElement>('[role="checkbox"]');
    await act(async () => boxes[1]?.click());
    expect(container.textContent).toContain("selectedCount");

    list.mockRejectedValueOnce(new ApiError(429, "rate_limited", "Slow down"));
    await refresh();

    expect(container.textContent).toContain("Challenge 1");
    expect(container.textContent).toContain("Challenge 2");
    expect(container.textContent).toContain("selectedCount");
    expect(container.textContent).toContain("staleDataNotice");
    expect(container.textContent).not.toContain("Slow down");
  });

  it("keeps the selection across a successful refresh and drops deleted rows", async () => {
    list.mockResolvedValueOnce({ challenges: [challenge(1), challenge(2)] });
    await render();
    const boxes = container.querySelectorAll<HTMLElement>('[role="checkbox"]');
    await act(async () => boxes[1]?.click());
    await act(async () => boxes[2]?.click());

    list.mockResolvedValueOnce({ challenges: [challenge(1)] });
    await refresh();

    expect(container.textContent).not.toContain("Challenge 2");
    expect(container.textContent).toContain("selectedCount");
  });

  it("shows the error only when the first load fails", async () => {
    list.mockRejectedValueOnce(new ApiError(429, "rate_limited", "Slow down"));
    await render();
    expect(container.textContent).toContain("apiErrorRateLimited");
    expect(container.textContent).not.toContain("staleDataNotice");
  });
});
