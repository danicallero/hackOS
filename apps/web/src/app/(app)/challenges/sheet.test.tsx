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
const session = vi.hoisted(() => ({ admin: true }));
const navigation = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: navigation.replace }),
  usePathname: () => "/challenges",
  useSearchParams: () => new URLSearchParams(navigation.search),
}));
vi.mock("@/lib/i18n", () => {
  const value = { t: (key: string) => key, language: "en" };
  return { LOCALE_CODES: { en: "en-GB" }, useLocale: () => value };
});
vi.mock("@/lib/session", () => ({
  useMe: () => ({ id: 1 }),
  useSessionContext: () => ({
    canAny: () => session.admin,
    me: { isSponsorRep: !session.admin },
  }),
}));
vi.mock("@/hooks/use-editions", () => ({ useViewedEditionKey: () => null }));
vi.mock("@/hooks/use-event-source", () => ({ useEventSource: () => ({ connected: true }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  isNotFoundError: () => false,
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() },
}));

import userEvent from "@testing-library/user-event";
import { PageHeader } from "@/components/common/page-header";
import { api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import { ChallengesSheet } from "./challenges-sheet";
import ChallengesPage from "./page";

const challenge = (id: number, company: number, extra: object = {}) => ({
  id,
  title: `Challenge ${id}`,
  title_i18n: null,
  description: "",
  criteria: "",
  prizes: [],
  observations: "",
  prize_observations: "",
  visibility: "hidden",
  available_from: null,
  enterprise_id: company,
  enterprise_name: `Company ${company}`,
  ...extra,
});

let root: Root;
let container: HTMLDivElement;
let rows: ReturnType<typeof challenge>[];
const user = userEvent.setup();

beforeEach(() => {
  vi.resetAllMocks();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  resetServerStateForTests();
  sessionStorage.clear();
  session.admin = true;
  navigation.search = "";
  rows = [challenge(1, 3), challenge(2, 4)];
  vi.mocked(api.get).mockImplementation((async (path: string) => {
    if (path === "/api/sponsor-pages/challenges") {
      return { body: { en: "", es: "", gl: "" }, shared: false };
    }
    if (path === "/api/enterprises") {
      return {
        enterprises: [
          { id: 3, name: "Company 3" },
          { id: 4, name: "Company 4" },
        ],
      };
    }
    return { challenges: rows };
  }) as typeof api.get);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = () =>
  act(async () => {
    root.render(
      <ChallengesSheet
        scope="all"
        header={(actions) => <PageHeader title="challenges" secondaryActions={actions} />}
      />,
    );
  });
const click = async (label: string) => {
  const button = [...document.querySelectorAll("button")].find(
    (b) => b.getAttribute("aria-label") === label || b.textContent === label,
  )!;
  await act(async () => {
    await user.click(button);
  });
};
const type = async (selector: string, text: string) => {
  const field = document.querySelector<HTMLElement>(selector)!;
  await act(async () => {
    await user.type(field, text);
  });
};
const names = () =>
  [...container.querySelectorAll('[data-challenges-column="title"]')].map(
    (c) => c.querySelector("button")?.textContent,
  );

describe("challenges sheet (H44, H71)", () => {
  it("renames an untranslated challenge in every language from its cell", async () => {
    vi.mocked(api.patch).mockResolvedValue({
      title: "Robots",
      title_i18n: { en: "Robots", es: "Robots", gl: "Robots" },
    });
    await render();
    await click("editScheduleFieldAria: Challenge 1");
    await type('textarea[aria-label="colChallenge"]', "{Control>}a{/Control}Robots{Enter}");
    expect(api.patch).toHaveBeenCalledWith("/api/challenges/1", {
      titleI18n: { en: "Robots", es: "Robots", gl: "Robots" },
    });
    expect(names()).toEqual(["Robots", "Challenge 2"]);
  });

  it("changes only the reader's language of a translated title", async () => {
    rows = [challenge(1, 3, { title_i18n: { en: "Robots", es: "Autómatas", gl: "Autómatas" } })];
    vi.mocked(api.patch).mockResolvedValue({ title_i18n: null, title: "Drones" });
    await render();
    await click("editScheduleFieldAria: Robots");
    await type('textarea[aria-label="colChallenge"]', "{Control>}a{/Control}Drones{Enter}");
    expect(api.patch).toHaveBeenCalledWith("/api/challenges/1", {
      titleI18n: { en: "Drones", es: "Autómatas", gl: "Autómatas" },
    });
  });

  it("keeps a visible challenge's title closed to its representative, not the notes", async () => {
    session.admin = false;
    rows = [challenge(1, 3, { visibility: "visible" })];
    await render();
    const row = container.querySelector('[data-challenges-column="title"]')!;
    expect(row.querySelector("button")).toBeNull();
    const notes = container.querySelector('[data-challenges-column="observations"]')!;
    expect(notes.querySelector("button")).not.toBeNull();
  });

  it("adds a challenge as a row of the sheet", async () => {
    vi.mocked(api.post).mockResolvedValue({});
    await render();
    await click("newChallenge");
    await type("#challenges-draft-item", "Drones{Enter}");
    expect(api.post).toHaveBeenCalledWith("/api/challenges", {
      enterpriseId: 3,
      observations: "",
      titleI18n: { en: "Drones", es: "Drones", gl: "Drones" },
    });
    expect(document.querySelector("#challenges-draft-item")).toBeNull();
  });

  it("opens filtered by the company in the address and then drops the parameter", async () => {
    navigation.search = "company=4";
    await act(async () => {
      root.render(<ChallengesPage />);
    });
    expect(names()).toEqual(["Challenge 2"]);
    expect(navigation.replace).toHaveBeenCalledWith("/challenges", { scroll: false });
  });
});
