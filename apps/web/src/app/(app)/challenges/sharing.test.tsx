import userEvent from "@testing-library/user-event";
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
const session = vi.hoisted(() => ({ rep: true, manager: false }));
const push = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-nav-visibility", () => ({ useNavVisibility: () => () => true }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, back: vi.fn() }),
  usePathname: () => "/challenges",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/i18n", () => {
  const value = { t: (key: string) => key, language: "en" };
  return { LOCALE_CODES: { en: "en-GB" }, useLocale: () => value };
});
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({
    canAny: () => session.manager,
    me: { isSponsorRep: session.rep },
  }),
  useMe: () => ({ isSponsorRep: session.rep }),
  useCan: () => session.manager,
}));
vi.mock("@/hooks/use-editions", () => ({ useViewedEditionKey: () => null }));
vi.mock("@/hooks/use-event-source", () => ({ useEventSource: () => ({ connected: true }) }));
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
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() },
}));

import { PageHeader } from "@/components/common/page-header";
import { ApiError, api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import { ChallengesSheet } from "./challenges-sheet";

const mine = {
  id: 1,
  title: "Own challenge",
  description: "",
  criteria: "",
  visibility: "hidden",
  available_from: null,
  enterprise_name: "Mine",
  enterprise_id: 3,
  prizes: [{ name: "Laptop" }, { name: "Keyboard" }],
};
const theirs = {
  id: 2,
  enterpriseId: 9,
  enterpriseName: "Rival",
  title: { en: "Rival challenge" },
  description: { en: "Build a rival thing" },
  prizes: [{ name: "Drone", link: "https://example.com/drone" }],
  observations: "Bring a charger",
};

function respond(shared: boolean) {
  vi.mocked(api.get).mockImplementation((async (path: string) => {
    if (path === "/api/sponsor-pages/challenges") {
      return { body: { en: "Do not repeat prizes", es: "", gl: "" }, shared };
    }
    if (path === "/api/sponsor-challenges") return { challenges: [theirs] };
    if (path === "/api/enterprises") return { enterprises: [{ id: 3, name: "Mine" }] };
    return { challenges: [mine] };
  }) as typeof api.get);
}
const sheet = (
  <ChallengesSheet
    scope="all"
    header={(actions, create) => (
      <PageHeader title="challenges" primaryAction={create} secondaryActions={actions} />
    )}
  />
);
const requested = () => vi.mocked(api.get).mock.calls.map(([path]) => path);

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.resetAllMocks();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  resetServerStateForTests();
  session.rep = true;
  session.manager = false;
  container = document.createElement("div");
  // The desktop table, not the phone list.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(node: React.ReactNode) {
  await act(async () => {
    root.render(node);
  });
}

const buttons = () => [...document.querySelectorAll("button")];
const labelled = (text: string) => buttons().find((button) => button.textContent === text);
function opener(title: string) {
  const row = [...container.querySelectorAll("tbody tr")].find((tr) =>
    tr.textContent?.includes(title),
  )!;
  return row.querySelector<HTMLElement>("td:first-child a, td:first-child button")!;
}

describe("cross-company challenges (H71)", () => {
  it("lists prize names and, once shared, other companies' challenges read-only", async () => {
    respond(true);
    await render(sheet);
    expect(container.textContent).toContain("Laptop, Keyboard");
    expect(container.textContent).toContain("Rival challenge");
    expect(container.textContent).toContain("Drone");
    expect(container.textContent).toContain("Bring a charger");
    expect(container.querySelector('a[href="/challenges/1"]')).not.toBeNull();
    expect(container.querySelector('a[href="/challenges/2"]')).toBeNull();
    expect(container.querySelector('[aria-label="sponsorPageSettings"]')).toBeNull();
    expect(container.querySelector('[role="checkbox"]')).toBeNull();
    expect(labelled("newChallenge")).toBeUndefined();
  });

  it("lists the reader's own company before the others' (H71)", async () => {
    respond(true);
    vi.mocked(api.get).mockImplementation((async (path: string) => {
      if (path === "/api/sponsor-pages/challenges")
        return { body: { en: "", es: "", gl: "" }, shared: true };
      if (path === "/api/sponsor-challenges")
        return { challenges: [{ ...theirs, enterpriseName: "Aardvark Example" }] };
      return { challenges: [mine] };
    }) as typeof api.get);
    await render(sheet);
    const titles = [...container.querySelectorAll("tbody tr")].map((tr) => tr.textContent ?? "");
    const own = titles.findIndex((text) => text.includes("Own challenge"));
    const other = titles.findIndex((text) => text.includes("Rival challenge"));
    expect(own).toBeGreaterThanOrEqual(0);
    expect(own).toBeLessThan(other);
  });

  it("opens another company's row as a labelled, read-only detail", async () => {
    respond(true);
    await render(sheet);
    await act(async () => opener("Rival challenge").click());
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain("Build a rival thing");
    expect(dialog.textContent).not.toContain("publicCriteria");
    expect(dialog.textContent).not.toContain("colVisibility");
    expect(dialog.textContent).toContain("Bring a charger");
    expect(dialog.querySelector('a[href="https://example.com/drone"]')?.textContent).toBe("Drone");
    expect(dialog.querySelector("input, textarea")).toBeNull();
  });

  it("opens the representative's own row in the full editor", async () => {
    respond(true);
    await render(sheet);
    expect(opener("Own challenge").getAttribute("href")).toBe("/challenges/1");
    expect(opener("Rival challenge").tagName).toBe("BUTTON");
  });

  it("does not ask for other companies' challenges while the page is not shared", async () => {
    respond(false);
    await render(sheet);
    expect(container.textContent).toContain("Own challenge");
    expect(container.textContent).not.toContain("Rival challenge");
    expect(requested()).not.toContain("/api/sponsor-challenges");
  });

  it("keeps a judge who is not a representative away from the sponsor endpoints", async () => {
    session.rep = false;
    respond(true);
    await render(sheet);
    expect(requested().filter((path) => path.startsWith("/api/sponsor"))).toEqual([]);
  });

  it("gives sponsor managers the sharing switch in the page settings", async () => {
    session.rep = false;
    session.manager = true;
    respond(false);
    vi.mocked(api.put).mockResolvedValue({ body: { en: "", es: "", gl: "" }, shared: true });
    await render(sheet);
    const user = userEvent.setup();
    await act(async () =>
      user.click(container.querySelector('[aria-label="sponsorPageSettings"]')!),
    );
    const toggle = () => document.querySelector('[role="menuitemcheckbox"]')!;
    await act(async () => user.click(toggle()));
    expect(api.put).toHaveBeenCalledWith("/api/sponsor-pages/challenges", { shared: true });
    // The menu stays open, showing the new state.
    expect(toggle().getAttribute("aria-checked")).toBe("true");
  });

  it.each([
    [403, "apiErrorForbidden", false],
    [503, "apiErrorServer", true],
  ])("explains a %i and offers retry only when it can help", async (status, message, retry) => {
    vi.mocked(api.get).mockRejectedValue(new ApiError(status, "error", "Failed"));
    await render(sheet);
    expect(container.textContent).toContain(message);
    expect(container.textContent?.includes("retry")).toBe(retry);
  });
});
