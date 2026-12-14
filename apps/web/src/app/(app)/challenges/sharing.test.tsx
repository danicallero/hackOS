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

const session = vi.hoisted(() => ({ rep: true, manager: false }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  usePathname: () => "/challenges",
  useParams: () => ({ id: "2" }),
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
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));

import { ApiError, api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import ChallengesPage from "./page";
import SharedChallengePage from "./shared/[id]/page";

const mine = {
  id: 1,
  title: "Own challenge",
  description: "",
  criteria: "",
  visibility: "hidden",
  available_from: null,
  enterprise_name: "Mine",
  prizes: [{ name: "Laptop" }, { name: "Keyboard" }],
};
const theirs = {
  id: 2,
  enterpriseId: 9,
  enterpriseName: "Rival",
  title: { en: "Rival challenge" },
  description: { en: "Build a rival thing" },
  criteria: { en: "Originality" },
  prizes: [{ name: "Drone", link: "https://example.com/drone" }],
};

function respond(shared: boolean) {
  vi.mocked(api.get).mockImplementation((async (path: string) => {
    if (path === "/api/sponsor-pages/challenges") {
      return { body: { en: "Do not repeat prizes", es: "", gl: "" }, shared };
    }
    if (path === "/api/sponsor-challenges") return { challenges: [theirs] };
    if (path === "/api/sponsor-challenges/2") return theirs;
    return { challenges: [mine] };
  }) as typeof api.get);
}
const requested = () => vi.mocked(api.get).mock.calls.map(([path]) => path);

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.resetAllMocks();
  resetServerStateForTests();
  session.rep = true;
  session.manager = false;
  container = document.createElement("div");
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

describe("cross-company challenges (H71)", () => {
  it("lists prize names and, once shared, other companies' challenges read-only", async () => {
    respond(true);
    await render(<ChallengesPage />);
    expect(container.textContent).toContain("Laptop, Keyboard");
    expect(container.textContent).toContain("Rival challenge");
    expect(container.textContent).toContain("Drone");
    expect(container.querySelector('a[href="/challenges/shared/2"]')).not.toBeNull();
    expect(container.querySelector('a[href="/challenges/1"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="sponsorPageSettings"]')).toBeNull();
  });

  it("does not ask for other companies' challenges while the page is not shared", async () => {
    respond(false);
    await render(<ChallengesPage />);
    expect(container.textContent).toContain("Own challenge");
    expect(container.textContent).not.toContain("Rival challenge");
    expect(requested()).not.toContain("/api/sponsor-challenges");
  });

  it("keeps a judge who is not a representative away from the sponsor endpoints", async () => {
    session.rep = false;
    respond(true);
    await render(<ChallengesPage />);
    await render(<SharedChallengePage />);
    expect(requested().filter((path) => path.startsWith("/api/sponsor"))).toEqual([]);
  });

  it("gives sponsor managers the sharing switch in the page settings", async () => {
    session.rep = false;
    session.manager = true;
    respond(false);
    vi.mocked(api.put).mockResolvedValue({ body: { en: "", es: "", gl: "" }, shared: true });
    await render(<ChallengesPage />);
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

  it("shows another company's challenge without an editor", async () => {
    respond(true);
    await render(<SharedChallengePage />);
    expect(container.querySelector("h1")?.textContent).toBe("Rival challenge");
    expect(container.textContent).toContain("Rival");
    expect(container.textContent).toContain("Build a rival thing");
    expect(container.textContent).toContain("Originality");
    expect(container.querySelector('a[href="https://example.com/drone"]')?.textContent).toBe(
      "Drone",
    );
    expect(container.querySelector('a[href="/challenges"]')).not.toBeNull();
    expect(container.querySelector("input, textarea")).toBeNull();
  });

  it.each([
    [403, "apiErrorForbidden", false],
    [503, "apiErrorServer", true],
  ])("explains a %i and offers retry only when it can help", async (status, message, retry) => {
    vi.mocked(api.get).mockRejectedValue(new ApiError(status, "error", "Failed"));
    await render(<SharedChallengePage />);
    expect(container.textContent).toContain(message);
    expect(container.textContent?.includes("retry")).toBe(retry);
  });
});
