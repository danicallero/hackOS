import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ActivityStatisticsPage from "./page";

// H27: a meal's or activity's live figures are a page of their own, linked from the During tables.

const route = vi.hoisted(() => ({ params: { kind: "meals", id: "5" }, can: true }));
vi.mock("@/hooks/use-nav-visibility", () => ({ useNavVisibility: () => () => true }));
vi.mock("next/navigation", () => ({
  useParams: () => route.params,
  usePathname: () => "/logistics/stats/meals/5",
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/lib/session", () => ({
  useCan: () => route.can,
  useMe: () => null,
  useSessionContext: () => ({ status: "authenticated" }),
}));
const stats = {
  currentlyPresent: 10,
  meals: [
    { activityId: 5, name: "Lunch", served: 8, distinctPeople: 6, repeats: 2, presentAttendees: 4 },
  ],
  activities: [],
};
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: (
    _f: unknown,
    _s: unknown,
    _e: unknown,
    { resourceKey }: { resourceKey: string[] },
  ) => ({
    data: resourceKey[1] === "stats" ? stats : { meals: [] },
    error: null,
    connected: true,
    refetch: vi.fn(),
  }),
}));
vi.mock("../../stats-chart", () => ({ StatsChart: () => null }));
const t = (key: string) => key;
vi.mock("@/lib/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t, language: "en" }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  route.params = { kind: "meals", id: "5" };
  route.can = true;
});

const render = () => act(async () => root.render(<ActivityStatisticsPage />));

describe("ActivityStatisticsPage", () => {
  it("titles the page with the meal and shows its figures without a dialog", async () => {
    await render();
    expect(container.querySelector("h1")?.textContent).toBe("Lunch");
    expect(container.textContent).toContain("mealServingBreakdown");
    expect(container.querySelector('a[href="/logistics/stats?tab=during"]')).not.toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("answers not found for an unknown meal or kind", async () => {
    route.params = { kind: "meals", id: "99" };
    await render();
    expect(container.textContent).toContain("pageNotFound");
    route.params = { kind: "rooms", id: "5" };
    await render();
    expect(container.textContent).toContain("pageNotFound");
  });

  it("refuses without the statistics capability", async () => {
    route.can = false;
    await render();
    expect(container.textContent).toContain("noAccessTitle");
  });
});
