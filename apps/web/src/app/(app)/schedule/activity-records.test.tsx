import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/lib/i18n";
import type { ScannableActivity, ScannableSummary } from "@/lib/logistics";
import { ActivityRecords } from "./activity-records";

type Response = { items: ScannableActivity[]; summary: ScannableSummary };
const live = vi.hoisted(() => ({ data: null as unknown, loading: false, error: null as unknown }));

vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: () => ({ ...live, refetch: () => undefined }),
}));
vi.mock("@/lib/session", () => ({ useMe: () => null, useCan: () => false }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/schedule",
  useRouter: () => ({ push: () => undefined, prefetch: () => undefined }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(live, { data: null, loading: false, error: null });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const show = (state: Partial<{ data: Response; loading: boolean; error: unknown }>) => {
  Object.assign(live, state);
  act(() =>
    root.render(
      <LocaleProvider>
        <ActivityRecords />
      </LocaleProvider>,
    ),
  );
};
const row = (activityId: number, category: string, count: number, repeats: number) => ({
  activityId,
  name: `Activity ${activityId}`,
  category,
  count,
  distinctPeople: count - repeats,
  repeats,
});
const figure = (id: string) =>
  [...host.querySelectorAll(`[data-kpi="${id}"] dd`)].map((node) => node.textContent);

it("sums up who took part, the meals and the activities (H25-H27)", () => {
  show({
    data: {
      items: [row(1, "meal", 120, 20), row(2, "meal", 90, 0), row(3, "workshop", 40, 0)],
      summary: { people: 130, activityPeople: 35, accredited: 160, accreditedPeople: 128 },
    },
  });
  expect(figure("people")).toEqual(["130", "80% de los acreditados"]);
  expect(figure("meals")).toEqual(["210", "Repeticiones: 20"]);
  expect(figure("activities")).toEqual(["40", "Personas: 35"]);
});

it("reads as unknown, not zero, when the figures did not load", () => {
  show({ error: new Error("offline") });
  expect(figure("people")[0]).toBe("Sin datos");
  expect(figure("meals")[0]).toBe("Sin datos");
});

it("shows no figures over an empty list", () => {
  show({
    data: {
      items: [],
      summary: { people: 0, activityPeople: 0, accredited: 0, accreditedPeople: 0 },
    },
  });
  expect(host.querySelector('[data-slot="kpi-strip"]')).toBeNull();
});
