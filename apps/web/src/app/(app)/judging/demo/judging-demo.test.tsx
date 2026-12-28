import {
  findAllByText,
  findByRole,
  findByText,
  fireEvent,
  queryByText,
  waitFor,
} from "@testing-library/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { JUDGING_ANCHORS, judgingAnchorSelector } from "../judging-anchors";
import { JudgingDemo, useJudgingDemo } from "./judging-demo";

const t = (key: string) => key;
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t, language: "en" }),
}));
vi.mock("@/lib/session", () => {
  const session = {
    can: () => true,
    canAny: () => true,
    me: { id: 1, name: "Uxía", surname: "Rei" },
  };
  return { useSessionContext: () => session };
});
const search = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/judging/demo",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.value),
}));

let container: HTMLDivElement;
let root: Root;
let requests: string[];

beforeEach(() => {
  requests = [];
  search.value = "";
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), "http://x");
      requests.push(`${init?.method ?? "GET"} ${url.pathname}`);
      return new Response(JSON.stringify({ template: [], sections: [], version: 1 }), {
        headers: { "content-type": "application/json" },
      });
    }),
  );
  vi.stubGlobal(
    "EventSource",
    class {
      constructor() {
        throw new Error("The demo must not open a stream");
      }
    },
  );
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal(
    "DOMRect",
    class {
      constructor(
        public x = 0,
        public y = 0,
        public width = 0,
        public height = 0,
      ) {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

let demo: ReturnType<typeof useJudgingDemo>;
function Probe() {
  demo = useJudgingDemo();
  return null;
}

async function mount() {
  await act(async () =>
    root.render(
      <TooltipProvider>
        <SidebarProvider>
          <JudgingDemo>
            <Probe />
          </JudgingDemo>
        </SidebarProvider>
      </TooltipProvider>,
    ),
  );
}

async function render() {
  await mount();
  await findAllByText(container, "Orballo");
}

const anchor = (name: Parameters<typeof judgingAnchorSelector>[0], entryId?: number) =>
  container.querySelector<HTMLElement>(judgingAnchorSelector(name, entryId));

it("runs a whole evaluation on the real screens with only the form read from the API", async () => {
  await render();
  const bringIn = anchor(JUDGING_ANCHORS.bringIn, 1);
  expect(bringIn).not.toBeNull();
  await act(async () => fireEvent.click(bringIn as HTMLElement));
  await waitFor(
    () => expect(anchor(JUDGING_ANCHORS.start, 1)?.hasAttribute("aria-disabled")).toBe(false),
    { timeout: 2000 },
  );
  await act(async () => fireEvent.click(anchor(JUDGING_ANCHORS.start, 1) as HTMLElement));
  await waitFor(() => expect(demo.engine.getSnapshot().activeStatus).toBe("presenting"));

  await act(async () => {
    demo.engine.saveReview(1, { scores: { innovation: 8, execution: 7 } });
  });
  await waitFor(() => expect(demo.engine.getSnapshot().reviewedIds).toContain(1));
  expect(requests).toEqual(["GET /api/projects/form"]);
});

it("starts over with the initial queue", async () => {
  await render();
  const first = demo.engine;
  await act(async () => {
    first.entryAction(1, "no-show");
  });
  await act(async () => fireEvent.click(anchor(JUDGING_ANCHORS.demoReset) as HTMLElement));
  await waitFor(() => expect(demo.engine).not.toBe(first));
  expect(demo.engine.getSnapshot()).toMatchObject({ calledIds: [1, 2], finishedOne: false });
});

it("says it is a demo and has no link to itself", async () => {
  await render();
  await findByRole(container, "note");
  expect(queryByText(container, "judgingDemoNotice", { exact: false })).not.toBeNull();
  expect(container.querySelector('a[href="/judging/demo"]')).toBeNull();
});

it("evaluates with the form from its builder, also after starting over", async () => {
  const label = { en: "Impact", es: "Impacto", gl: "Impacto" };
  const panel = [{ key: "impact", kind: "scale", label, min: 1, max: 5, required: true }];
  search.value = "form=builder";
  vi.stubGlobal("sessionStorage", {
    getItem: () => JSON.stringify({ title: "Best hack", questions: panel }),
  });
  await render();
  expect(demo.engine.roomView().challenge?.title).toBe("Best hack");
  expect(demo.engine.roomView().challenge?.judging_panel_criteria).toEqual(panel);
  const first = demo.engine;
  await act(async () => fireEvent.click(anchor(JUDGING_ANCHORS.demoReset) as HTMLElement));
  await waitFor(() => expect(demo.engine).not.toBe(first));
  expect(demo.engine.roomView().challenge?.judging_panel_criteria).toEqual(panel);
});

it("does not fall back to another form when the builder's is gone", async () => {
  search.value = "form=builder";
  vi.stubGlobal("sessionStorage", { getItem: () => null });
  await mount();
  await findByText(container, "judgingDemoFormGone");
  expect(queryByText(container, "Orballo")).toBeNull();
});

const tourStep = () =>
  document.querySelector("[data-judging-tour]")?.getAttribute("data-judging-tour");
const press = async (name: string) => {
  const panel = document.querySelector<HTMLElement>("[data-judging-tour]");
  await act(async () =>
    fireEvent.click(await findByRole(panel as HTMLElement, "button", { name })),
  );
};

it("opens the tutorial the first time only, and again on request", async () => {
  await render();
  expect(tourStep()).toBe("welcome");
  await press("judgingTourSkip");
  expect(tourStep()).toBeUndefined();

  await act(async () => root.unmount());
  root = createRoot(container);
  await render();
  expect(tourStep()).toBeUndefined();
  await act(async () => fireEvent.click(anchor(JUDGING_ANCHORS.demoTour) as HTMLElement));
  expect(tourStep()).toBe("welcome");
});

it("moves the tutorial on with what the person does", async () => {
  await render();
  for (const step of ["waiting", "notify", "queue", "bringIn"]) {
    await press("next");
    expect(tourStep()).toBe(step);
  }
  await act(async () => fireEvent.click(anchor(JUDGING_ANCHORS.bringIn, 1) as HTMLElement));
  await waitFor(() => expect(tourStep()).toBe("project"));
});

it("stops gliding when the next step points at the same control", async () => {
  await render();
  // With nobody called, "waiting" and "notify" both point at the waiting room.
  await act(async () => {
    demo.engine.entryAction(1, "no-show");
    demo.engine.entryAction(2, "no-show");
  });
  const gliding = () => document.querySelector("[data-judging-tour-ring][data-gliding]");
  await press("next");
  await waitFor(() => expect(gliding()).toBeNull(), { timeout: 2000 });
  await press("next");
  expect(tourStep()).toBe("notify");
  expect(gliding()).not.toBeNull();
  await waitFor(() => expect(gliding()).toBeNull(), { timeout: 2000 });
});
