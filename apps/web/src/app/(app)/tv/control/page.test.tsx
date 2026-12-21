import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { resetServerStateForTests, setServerStateIdentity } from "@/lib/server-state";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const sse = vi.hoisted(() => ({ onEvent: undefined as undefined | (() => void) }));

vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  ApiError: class ApiError extends Error {},
}));
vi.mock("@/hooks/use-event-source", () => ({
  useEventSource: (_scope: string, options: { onEvent: () => void }) => {
    sse.onEvent = options.onEvent;
    return { connected: true };
  },
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/lib/session", () => ({ useCan: () => true }));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/i18n", () => {
  const value = { t: (key: string) => key, language: "en" };
  return {
    useLocale: () => value,
    isLanguage: (candidate: string) => ["es", "gl", "en"].includes(candidate),
    languageName: (candidate: string) => candidate,
  };
});

const get = vi.mocked(api.get);
const calls = (path: string) => get.mock.calls.filter(([requested]) => requested === path).length;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  resetServerStateForTests();
  setServerStateIdentity(1);
  get.mockReset();
  get.mockImplementation((async (path: string) => {
    if (path === "/api/tv/mode")
      return { mode: "live", payload: null, broadcastAt: null, source: "default" };
    if (path === "/api/tv/config") return { wifi: null, language: null };
    if (path === "/api/public/event") return { name: "Event" };
    if (path === "/api/tv/github") return { projects: [], people: [] };
    if (path === "/api/tv/connections") return { nodes: [], edges: [] };
    if (path === "/api/tv/pulse")
      return {
        window: {},
        totals: { commits: 0, pullRequests: 0, merged: 0, activeTeams: 0 },
        buckets: [],
      };
    return { items: [] };
  }) as typeof api.get);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  vi.unstubAllGlobals();
  act(() => root.unmount());
  container.remove();
});

async function mount() {
  const { default: TvControlPage } = await import("./page");
  await act(async () => root.render(<TvControlPage />));
}

describe("TV control reads each URL once (#1495)", () => {
  it("loads mode, config, event, schedule and sponsors a single time on mount", async () => {
    await mount();
    expect(container.querySelector("iframe")).not.toBeNull();
    // The embedded /tv iframe is its own document and is not part of this count.
    expect(calls("/api/tv/mode")).toBe(1);
    expect(calls("/api/tv/config")).toBe(1);
    expect(calls("/api/public/event")).toBe(1);
    expect(calls("/api/public/activities")).toBe(1);
    expect(calls("/api/public/sponsors?kind=sponsor")).toBe(1);
  });

  it("re-reads the broadcast state after a TV event but not the draft preview data", async () => {
    await mount();
    await act(async () => sse.onEvent?.());
    expect(calls("/api/tv/mode")).toBe(2);
    expect(calls("/api/tv/config")).toBe(2);
    expect(calls("/api/public/event")).toBe(1);
    expect(calls("/api/public/activities")).toBe(1);
    expect(calls("/api/public/sponsors?kind=sponsor")).toBe(1);
  });

  it("remounting within the reuse window reuses operator state and preview data", async () => {
    await mount();
    act(() => root.unmount());
    root = createRoot(container);
    await mount();
    expect(calls("/api/tv/mode")).toBe(1);
    expect(calls("/api/tv/config")).toBe(1);
    expect(calls("/api/public/event")).toBe(1);
    expect(calls("/api/public/activities")).toBe(1);
    expect(calls("/api/public/sponsors?kind=sponsor")).toBe(1);
  });
});
