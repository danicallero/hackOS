import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { InvitationEntry } from "@/lib/invitations";
import { resetServerStateForTests } from "@/lib/server-state";
import { InvitationsScreen } from "./invitations-tab";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const address = vi.hoisted(() => ({ search: "" }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("@/lib/i18n", async (importOriginal) => {
  const locale = {
    t: (key: string, values: Record<string, string | number> = {}) =>
      Object.keys(values).length ? `${key} ${JSON.stringify(values)}` : key,
    language: "en",
  };
  return { ...(await importOriginal<typeof import("@/lib/i18n")>()), useLocale: () => locale };
});
vi.mock("@/lib/session", () => ({
  useCan: () => true,
  useMe: () => ({ id: 1 }),
  useSessionContext: () => ({ me: { id: 1 }, canAny: () => true }),
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/lib/use-event-source", () => ({ useEventSource: () => ({ connected: true }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(address.search),
}));

const get = vi.mocked(api.get);
const COUNTS = { all: 60, active: 40, expired: 10, used: 5, withdrawn: 3, exhausted: 2 };

function entry(id: number): InvitationEntry {
  return {
    source: "email",
    id,
    email: `person${id}@example.com`,
    url: null,
    token: `t${id}`,
    kind: "staff",
    enterpriseId: null,
    enterpriseName: null,
    applicationName: null,
    roleIds: [],
    maxRedeems: null,
    redeemedCount: 0,
    status: "active",
    expiresAt: "2026-12-30T10:00:00.000Z",
    usedAt: null,
    usedByName: null,
    usedByEmail: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    createdByName: null,
    redemptions: [],
  };
}

function directoryCalls() {
  return get.mock.calls
    .filter(([path]) => path === "/api/invites/directory")
    .map(([, options]) => (options as { query: Record<string, unknown> }).query);
}

let container: HTMLDivElement;
let root: Root;

async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

beforeEach(async () => {
  vi.useFakeTimers();
  resetServerStateForTests();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  // Wide enough for the table, so the phone list does not repeat every row.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
  get.mockImplementation(async (path, options) => {
    if (path !== "/api/invites/directory") return [];
    const query = (options as { query: { offset: number; limit: number } }).query;
    const all = Array.from({ length: 60 }, (_, i) => entry(i + 1));
    return {
      items: all.slice(query.offset, query.offset + query.limit),
      total: all.length,
      counts: COUNTS,
    };
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<InvitationsScreen />));
  await flush();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  get.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const button = (name: string) =>
  [...container.querySelectorAll("button")].find((b) => b.textContent === name) as
    | HTMLButtonElement
    | undefined;

describe("invitations workspace paging", () => {
  it("loads one bounded page of the active invitations instead of the whole list", () => {
    expect(directoryCalls()).toEqual([
      { status: "active", q: undefined, sort: "created", dir: "desc", limit: 25, offset: 0 },
    ]);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(25);
    expect(container.textContent).toContain('rangeOfTotal {"start":1,"end":25,"total":60}');
  });

  it("pages forward and back with the range pager", async () => {
    await act(async () => button("next")?.click());
    await flush();
    expect(directoryCalls().at(-1)?.offset).toBe(25);
    expect(container.textContent).toContain("person26@example.com");
    expect(container.textContent).toContain('"start":26,"end":50');

    await act(async () => button("previous")?.click());
    await flush();
    expect(container.textContent).toContain("person1@example.com");
    expect(container.textContent).toContain('"start":1,"end":25');
  });

  it("searches on the server once typing settles and returns to the first page", async () => {
    await act(async () => button("next")?.click());
    await flush();
    const input = container.querySelector<HTMLInputElement>("#invitation-search");
    expect(input).not.toBeNull();
    const before = directoryCalls().length;
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")
        ?.set as (value: string) => void;
      setValue.call(input, "ana");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(directoryCalls()).toHaveLength(before);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    await flush();
    expect(directoryCalls().at(-1)).toMatchObject({ q: "ana", offset: 0 });
    expect(directoryCalls()).toHaveLength(before + 1);
  });
});

describe("invitation inspector", () => {
  const chooseWithdraw = async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync });
    const menu = document.body.querySelector<HTMLElement>(
      '[role="dialog"] [aria-label="moreActions"]',
    );
    await act(async () => user.click(menu!));
    await act(async () => user.click(document.body.querySelector('[role="menuitem"]')!));
    await flush();
  };
  const panelButton = (name: string) =>
    [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === name) as
      | HTMLButtonElement
      | undefined;

  it("asks to withdraw inside the panel, not in a second dialog, then withdraws", async () => {
    const post = vi.mocked(api.post);
    post.mockResolvedValue({});
    await act(async () => container.querySelector<HTMLElement>("tbody tr")?.click());
    await flush();
    await chooseWithdraw();
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.body.textContent).toContain("withdrawInvitationDesc");

    await act(async () => panelButton("cancel")?.click());
    expect(document.body.textContent).not.toContain("withdrawInvitationDesc");
    expect(post).not.toHaveBeenCalled();

    await chooseWithdraw();
    await act(async () => panelButton("withdrawInvitation")?.click());
    await flush();
    expect(post).toHaveBeenCalledWith("/api/invites/1/expire");
  });
});

describe("invitation without a claim link (H8, H10)", () => {
  const show = async (row: Partial<InvitationEntry>, sponsorOnly = false) => {
    act(() => root.unmount());
    get.mockImplementation(async (path) =>
      path === "/api/invites/directory"
        ? { items: [{ ...entry(1), url: null, token: null, ...row }], total: 1, counts: COUNTS }
        : [],
    );
    resetServerStateForTests();
    root = createRoot(container);
    await act(async () => root.render(<InvitationsScreen sponsorOnly={sponsorOnly} />));
    await flush();
    expect(container.innerHTML).not.toContain("copyInviteLink");
    await act(async () => container.querySelector<HTMLElement>("tbody tr")?.click());
    await flush();
    return document.body.querySelector('[role="dialog"]')?.textContent ?? "";
  };

  it("opens an email invitation with neither copy nor resend", async () => {
    const panel = await show({});
    expect(panel).toContain("person1@example.com");
    expect(panel).not.toContain("copyInviteLink");
    expect(panel).not.toContain("resendEmail");
  });

  it("lets only an invitation manager withdraw such a link", async () => {
    const link = { source: "user-link", email: null, enterpriseName: "Acme" } as const;
    expect(await show(link)).toContain("withdrawLink");
    expect(await show(link, true)).not.toContain("withdrawLink");
  });
});

describe("invitations filter (H5)", () => {
  it("reads its status from the link and does not call an empty filter an empty list", async () => {
    act(() => root.unmount());
    address.search = "status=expired";
    get.mockImplementation(async (path) =>
      path === "/api/invites/directory" ? { items: [], total: 0, counts: COUNTS } : [],
    );
    resetServerStateForTests();
    root = createRoot(container);
    await act(async () => root.render(<InvitationsScreen />));
    await flush();
    expect(directoryCalls().at(-1)?.status).toBe("expired");
    expect(container.textContent).toContain("noResultsLabel");
    expect(container.textContent).not.toContain("noActiveInvitations");
    address.search = "";
  });
});
