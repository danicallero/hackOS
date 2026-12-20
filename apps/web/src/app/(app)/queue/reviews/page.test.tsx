import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import ReviewsOverviewPage from "./page";

// H46: search, filters, sort and paging are server requests over the whole list.

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: vi.fn() },
}));
vi.mock("@/components/common/section-navigation", () => ({
  ProjectsSectionHeader: ({ secondaryActions }: { secondaryActions?: React.ReactNode }) => (
    <header>{secondaryActions}</header>
  ),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/i18n", async (importOriginal) => {
  const locale = {
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key}:${Object.values(values).join("/")}` : key,
    language: "en",
  };
  return { ...(await importOriginal<typeof import("@/lib/i18n")>()), useLocale: () => locale };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/queue/reviews",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const get = vi.mocked(api.get);
let container: HTMLDivElement;
let root: Root;

const row = (id: number) => ({
  entryId: id,
  challengeId: 1,
  challengeTitle: "Queue",
  appliedChallenges: [],
  repoId: id,
  repoName: `Team ${id}`,
  roomId: null,
  roomName: null,
  status: null,
  nota: null,
  judges: [],
  updatedAt: null,
});
const listCalls = () =>
  get.mock.calls
    .filter(([path]) => path === "/api/queue/reviews")
    .map(([, options]) => (options as { query: Record<string, unknown> }).query);

beforeEach(async () => {
  resetServerStateForTests();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  get.mockImplementation(async (path) =>
    path === "/api/queue/reviews/facets"
      ? { queues: [], challenges: [], rooms: [], judges: [] }
      : {
          reviews: [row(1)],
          total: 60,
          counts: { submitted: 0, draft: 0, none: 60 },
        },
  );
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<ReviewsOverviewPage />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  get.mockReset();
  vi.unstubAllGlobals();
});

describe("reviews overview", () => {
  it("asks the server for one page at a time", async () => {
    expect(listCalls()).toEqual([{ limit: 25, offset: 0 }]);
    const next = [...container.querySelectorAll("button")].find((b) => b.textContent === "next");
    await act(async () => next?.click());
    expect(listCalls().at(-1)).toEqual({ limit: 25, offset: 25 });
  });

  it("sends a debounced search to the server and returns to the first page", async () => {
    const user = userEvent.setup();
    const next = [...container.querySelectorAll("button")].find((b) => b.textContent === "next");
    await act(async () => next?.click());
    const input = container.querySelector<HTMLInputElement>("#reviews-search");
    await act(async () => user.type(input as HTMLInputElement, "ana"));
    expect(listCalls().some((query) => query.q !== undefined)).toBe(false);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 450)));
    expect(listCalls().at(-1)).toEqual({ q: "ana", limit: 25, offset: 0 });
  });
});
