import { findByRole, findByText, fireEvent, queryByText, waitFor } from "@testing-library/dom";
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
vi.mock("next/navigation", () => ({
  usePathname: () => "/judging/demo",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

let container: HTMLDivElement;
let root: Root;
let requests: string[];

beforeEach(() => {
  requests = [];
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

async function render() {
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
  await findByText(container, "Orballo");
}

const anchor = (name: Parameters<typeof judgingAnchorSelector>[0], entryId?: number) =>
  container.querySelector<HTMLElement>(judgingAnchorSelector(name, entryId));

it("runs a whole evaluation on the real screens with only the form read from the API", async () => {
  await render();
  const bringIn = anchor(JUDGING_ANCHORS.bringIn, 1);
  expect(bringIn).not.toBeNull();
  await act(async () => fireEvent.click(bringIn as HTMLElement));
  await waitFor(() => expect(anchor(JUDGING_ANCHORS.project, 1)).not.toBeNull());
  await act(async () => fireEvent.click(anchor(JUDGING_ANCHORS.start, 1) as HTMLElement));
  await waitFor(() => expect(anchor(JUDGING_ANCHORS.timerToggle, 1)).not.toBeNull());

  await act(async () => {
    demo.engine.saveReview(1, { scores: { innovation: 8, execution: 7 }, submit: true });
  });
  await waitFor(() => expect(demo.engine.getSnapshot().submittedIds).toContain(1));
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
  expect(demo.engine.getSnapshot()).toMatchObject({ calledIds: [1, 2], lastAction: null });
});

it("says it is a demo and has no link to itself", async () => {
  await render();
  await findByRole(container, "note");
  expect(queryByText(container, "judgingDemoNotice", { exact: false })).not.toBeNull();
  expect(container.querySelector('a[href="/judging/demo"]')).toBeNull();
});
