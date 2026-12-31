import {
  CAMPAIGN_OBJECTIVE_MAX_LENGTH,
  type Campaign,
  type CampaignOutgoing,
  type CampaignSummary,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { getAllByRole, getByRole, getByText, queryByRole, queryByText } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { setupReactRoot } from "@/test/react-root";
import CampaignPage from "./[id]/page";
import CampaignsPage from "./page";

const view = vi.hoisted(() => ({
  caps: new Set<string>(),
  search: "",
  id: "7",
  push: vi.fn(),
}));

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
const router = { push: view.push, replace: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ id: view.id }),
  usePathname: () => "/campaigns",
  useSearchParams: () => new URLSearchParams(view.search),
}));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("@/lib/session", () => ({
  useCan: (capability: string) => view.caps.has(capability),
  useSessionContext: () => ({ status: "authenticated" }),
}));
vi.mock("@/hooks/use-nav-visibility", () => ({ useNavVisibility: () => () => false }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const t = (key: string, values: Record<string, string | number> = {}) =>
  [key, ...Object.values(values)].join(" ");
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));

const campaign = (overrides: Partial<Campaign> = {}): Campaign => ({
  id: 7,
  name: "Open applications",
  objective: "Fill 200 places",
  status: "active",
  isTemplate: false,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
  ...overrides,
});
const summary = (overrides: Partial<CampaignSummary> = {}): CampaignSummary => ({
  ...campaign(),
  ...{ emails: 0, posts: 0, pieces: 0, nextOutAt: null },
  ...overrides,
});
const page = <Item,>(...items: Item[]) => ({ items, total: items.length });
const refusal = (status: number, code: string) => new ApiError(status, "conflict", "raw", { code });

const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const patch = vi.mocked(api.patch);
const dom = setupReactRoot();
let user: ReturnType<typeof userEvent.setup>;

const render = (element: React.ReactNode) => act(async () => dom.root.render(element));
const click = (scope: HTMLElement, role: string, name: string) =>
  act(async () => user.click(getByRole(scope, role, { name })));
const type = (element: HTMLElement, text: string) => act(async () => user.type(element, text));
const field = (name: string) =>
  getByRole(document.body, "textbox", { name: new RegExp(`^${name}`) });

beforeEach(() => {
  stubRadixPointerMethods();
  window.sessionStorage.clear();
  resetServerStateForTests();
  view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE]);
  view.search = "";
  view.id = "7";
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  // Wide enough for the table, so the phone list is not mounted beside it.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
  user = userEvent.setup();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("campaign list (#1420)", () => {
  beforeEach(() => {
    view.search = "view=active";
  });

  it("asks nobody's data and shows nothing without permission to read", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_WRITE]);
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "campaignsDeniedDesc")).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });

  it("lists the active campaigns, each opening its page", async () => {
    get.mockResolvedValue(page(summary({ emails: 2, posts: 1 })));
    await render(<CampaignsPage />);
    expect(get.mock.calls[0][1]?.query).toEqual({ status: "active", limit: 50, offset: 0 });
    const row = getByRole(dom.container, "row", { name: /Open applications/ });
    expect(getByRole(row, "link").getAttribute("href")).toBe("/campaigns/7");
    expect(getByText(row, "campaignEmailCount 2, campaignPostCount 1")).toBeTruthy();
  });

  it("lists the archived ones in their own view", async () => {
    view.search = "view=archived";
    get.mockResolvedValue(page());
    await render(<CampaignsPage />);
    expect(get.mock.calls[0][1]?.query).toMatchObject({ status: "archived" });
    expect(getByText(dom.container, "noArchivedCampaigns")).toBeTruthy();
    expect(getAllByRole(dom.container, "button", { name: "create" })).toHaveLength(1);
  });

  it("gives a reader the list without any way to change it", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ]);
    get.mockResolvedValue(page(summary()));
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "Open applications")).toBeTruthy();
    expect(queryByRole(dom.container, "button", { name: "create" })).toBeNull();
    expect(queryByRole(dom.container, "button", { name: /rowActionsAria/ })).toBeNull();
  });

  it("archives at once and undoes it", async () => {
    get.mockResolvedValue(page(summary()));
    post.mockResolvedValue(campaign({ status: "archived" }));
    await render(<CampaignsPage />);
    get.mockResolvedValue(page());
    await click(dom.container, "button", "rowActionsAria Open applications");
    await click(document.body, "menuitem", "archive");
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/7/archive");
    expect(getByText(dom.container, "noActiveCampaigns")).toBeTruthy();

    const options = vi.mocked(toast.success).mock.calls[0][1] as {
      undo: () => void;
    };
    post.mockResolvedValue(campaign());
    get.mockResolvedValue(page(summary()));
    await act(async () => options.undo());
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/7/restore");
    expect(getByText(dom.container, "Open applications")).toBeTruthy();
  });

  it("steps back when the page it was on no longer exists", async () => {
    window.sessionStorage.setItem("campaigns-active:offset", "50");
    get.mockImplementation((async (_path: string, options: { query: { offset: number } }) =>
      options.query.offset === 0
        ? { items: [summary()], total: 50 }
        : { items: [], total: 50 }) as typeof api.get);
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "Open applications")).toBeTruthy();
  });

  it("says the list did not load and reads it again on Retry", async () => {
    get.mockRejectedValueOnce(new ApiError(503, "unavailable", "raw"));
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "couldNotLoadCampaigns")).toBeTruthy();
    expect(queryByText(dom.container, "noActiveCampaigns")).toBeNull();
    get.mockResolvedValue(page(summary()));
    await click(dom.container, "button", "retry");
    expect(getByText(dom.container, "Open applications")).toBeTruthy();
  });
});

describe("creating a campaign (#1420)", () => {
  const openPanel = async () => {
    await click(dom.container, "button", "create");
    await click(document.body, "menuitem", "campaignLabel");
  };
  beforeEach(async () => {
    view.search = "view=active";
    get.mockResolvedValue(page(summary()));
    await render(<CampaignsPage />);
    await openPanel();
  });

  it("asks for a name before calling the API", async () => {
    await type(field("name"), "   ");
    await click(document.body, "button", "create");
    expect(getByRole(document.body, "alert").textContent).toBe("fieldRequired");
    expect(post).not.toHaveBeenCalled();
  });

  it("creates it once however many times it is submitted, then opens it", async () => {
    let finish = (_created: Campaign) => {};
    post.mockReturnValue(new Promise((resolve) => (finish = resolve as typeof finish)));
    await type(field("name"), " Sponsors{Enter}{Enter}");
    await act(async () => finish(campaign({ id: 9 })));
    expect(post.mock.calls).toEqual([
      ["/api/campaigns", { name: "Sponsors", objective: null, isTemplate: false }],
    ]);
    expect(view.push).toHaveBeenCalledWith("/campaigns/9");
  });

  it("keeps an objective over the limit whole and does not send it", async () => {
    await type(field("name"), "Sponsors");
    const objective = field("campaignObjective") as HTMLTextAreaElement;
    const text = "a".repeat(CAMPAIGN_OBJECTIVE_MAX_LENGTH + 1);
    await act(async () => {
      objective.focus();
      await user.paste(text);
    });
    await click(document.body, "button", "create");
    expect(objective.value).toBe(text);
    expect(objective.getAttribute("aria-invalid")).toBe("true");
    expect(post).not.toHaveBeenCalled();
  });

  it("keeps the text when it fails, and when the panel is closed", async () => {
    post.mockRejectedValue(refusal(409, "edition_closed"));
    await type(field("name"), "Sponsors");
    await type(field("campaignObjective"), "Ten talks");
    await click(document.body, "button", "create");
    expect(getByText(document.body, "apiError_edition_closed")).toBeTruthy();
    await click(document.body, "button", "cancel");
    await openPanel();
    expect((field("name") as HTMLInputElement).value).toBe("Sponsors");
  });
});

describe("campaign calendar (#1420)", () => {
  const outgoing = (overrides: Partial<CampaignOutgoing> = {}): CampaignOutgoing => ({
    id: 5,
    campaignId: 7,
    kind: "email",
    name: "Doors open",
    status: "draft",
    revision: 1,
    author: null,
    approval: null,
    send: null,
    scheduledSend: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    campaign: { id: 7, name: "Open applications" },
    network: null,
    outAt: null,
    ...overrides,
  });
  const serve = (dated: CampaignOutgoing[], undated: CampaignOutgoing[]) =>
    get.mockImplementation((async (_path: string, { query }: { query: { dated?: boolean } }) =>
      page(...(query.dated === false ? undated : dated))) as typeof api.get);
  const queries = () => get.mock.calls.map(([, options]) => options?.query);

  it("opens on what goes out, each in its day, and on what has no day", async () => {
    const outAt = new Date().toISOString();
    const post = { kind: "social", network: "instagram" } as const;
    serve([outgoing({ outAt })], [outgoing({ ...post, id: 6, name: "Teaser" })]);
    await render(<CampaignsPage />);
    const cell = getByRole(dom.container, "cell", { current: false, name: /Doors open/ });
    expect(cell.querySelector("time")?.getAttribute("aria-current")).toBe("date");
    expect(getByRole(cell, "link").getAttribute("href")).toBe("/campaigns/7/deliveries/5");
    const waiting = getByRole(dom.container, "region", { name: "campaignUndated" });
    const link = getByRole(waiting, "link", { name: /^Teaser/ });
    expect(link.getAttribute("href")).toBe("/campaigns/7/deliveries/6");
    expect(link.textContent).toContain("Instagram");
    expect(link.textContent).toContain("Open applications");
  });

  it("asks for the days of the month on screen, of one kind when chosen", async () => {
    serve([], []);
    await render(<CampaignsPage />);
    const months = () => queries().filter((query) => query?.from) as { from: string; to: string }[];
    const [first] = months();
    await click(dom.container, "button", "nextMonth");
    const next = months().at(-1) ?? first;
    expect(Date.parse(next.from)).toBeGreaterThan(Date.parse(first.from));
    expect(Date.parse(next.to) - Date.parse(next.from)).toBeGreaterThan(27 * 86_400_000);
    await click(dom.container, "button", "today");
    await click(dom.container, "radio", "campaignPosts");
    expect(queries().slice(-2)).toMatchObject([{ kind: "social" }, { kind: "social" }]);
  });

  it("reads every page of a full month", async () => {
    const many = Array.from({ length: 200 }, (_, id) => outgoing({ id }));
    get.mockImplementation((async (
      _path: string,
      { query }: { query: { dated?: boolean; offset: number } },
    ) => page(...(query.dated === false || query.offset > 0 ? [] : many))) as typeof api.get);
    await render(<CampaignsPage />);
    expect(queries()).toContainEqual(expect.objectContaining({ limit: 200, offset: 200 }));
  });

  it("creates an email in a new campaign, and only one campaign however often it fails", async () => {
    serve([], []);
    await render(<CampaignsPage />);
    get.mockResolvedValue(page());
    await click(dom.container, "button", "create");
    await click(document.body, "menuitem", "campaignDeliveryEmail");
    await type(field("name"), "Welcome");
    await type(field("campaignNameOf"), "Sponsors");
    post.mockResolvedValueOnce(campaign({ id: 9, name: "Sponsors" }));
    post.mockRejectedValueOnce(refusal(409, "edition_closed"));
    get.mockResolvedValue(page(summary({ id: 9, name: "Sponsors" })));
    await click(document.body, "button", "create");
    expect(getByText(document.body, "apiError_edition_closed")).toBeTruthy();
    post.mockResolvedValueOnce({ id: 4, campaignId: 9 });
    await click(document.body, "button", "create");
    const email = { kind: "email", name: "Welcome" };
    expect(post.mock.calls).toEqual([
      ["/api/campaigns", { name: "Sponsors", objective: null }],
      ["/api/campaigns/9/deliveries", email],
      ["/api/campaigns/9/deliveries", email],
    ]);
    expect(view.push).toHaveBeenCalledWith("/campaigns/9/deliveries/4");
  });
});

describe("campaign templates (#1420)", () => {
  const template = summary({ id: 3, name: "Happy New Year", isTemplate: true, emails: 2 });
  const serve = (templates: CampaignSummary[], campaignId: number | null) =>
    get.mockImplementation((async (path: string, options?: { query?: { template?: string } }) => {
      if (path === "/api/campaigns/starters")
        return { items: [{ starter: "new_year", campaignId }] };
      if (path === "/api/campaigns/3") return template;
      if (path !== "/api/campaigns") return page();
      return page(...(options?.query?.template ? templates : []));
    }) as typeof api.get);

  const usesReadyMade = async () => {
    post.mockResolvedValueOnce(template).mockRejectedValueOnce(new Error("offline"));
    await click(document.body, "button", "create");
    getByText(document.body, "couldNotCreateCampaign");
    expect(view.push).not.toHaveBeenCalled();

    post.mockResolvedValueOnce(template).mockResolvedValueOnce(campaign({ id: 9 }));
    await click(document.body, "button", "create");
    const both = [
      ["/api/campaigns/starters/new_year"],
      ["/api/campaigns/3/copy", { name: "campaignStarter_new_year", isTemplate: false }],
    ];
    expect(post.mock.calls).toEqual([...both, ...both]);
    expect(view.push).toHaveBeenCalledWith("/campaigns/9");
  };

  it("makes a campaign from the ready-made one in one step, also after a failure", async () => {
    view.search = "view=templates";
    serve([], null);
    await render(<CampaignsPage />);
    expect(queryByText(dom.container, "noCampaignTemplates")).toBeNull();
    getByText(dom.container, "campaignStarter_new_year");
    await click(dom.container, "button", "campaignUseTemplate");
    await usesReadyMade();
  });

  it("offers the ready-made one when creating a campaign", async () => {
    serve([], null);
    await render(<CampaignsPage />);
    await click(dom.container, "button", "create");
    await click(document.body, "menuitem", "campaignLabel");
    await click(document.body, "combobox", "campaignStartFrom");
    await click(document.body, "option", "campaignStarter_new_year");
    expect(queryByText(document.body, "campaignObjective")).toBeNull();
    await type(field("name"), "campaignStarter_new_year");
    await usesReadyMade();
  });

  it("lists the ones there are, without offering again what is already there", async () => {
    view.search = "view=templates";
    serve([template], 3);
    await render(<CampaignsPage />);
    expect(getByRole(dom.container, "row", { name: /Happy New Year/ }).textContent).toContain(
      "campaignEmailCount 2",
    );
    expect(queryByText(dom.container, "campaignStarters")).toBeNull();
  });

  it("starts a campaign from one, with all it has", async () => {
    serve([template], 3);
    await render(<CampaignsPage />);
    await click(dom.container, "button", "create");
    await click(document.body, "menuitem", "campaignLabel");
    await click(document.body, "combobox", "campaignStartFrom");
    await click(document.body, "option", "Happy New Year");
    expect(queryByText(document.body, "campaignObjective")).toBeNull();
    await type(field("name"), "Happy 2027");
    post.mockResolvedValue(campaign({ id: 9 }));
    await click(document.body, "button", "create");
    expect(post.mock.calls).toEqual([
      ["/api/campaigns/3/copy", { name: "Happy 2027", isTemplate: false }],
    ]);
    expect(view.push).toHaveBeenCalledWith("/campaigns/9");
  });
});

describe("campaign page (#1420)", () => {
  const rename = async (from: string, to: string) => {
    await click(dom.container, "button", `name: ${from}`);
    const input = field("name");
    await act(async () => user.clear(input));
    await type(input, `${to}{Enter}`);
  };

  it("asks nobody's data without permission to read", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_WRITE]);
    await render(<CampaignPage />);
    expect(getByText(dom.container, "campaignsDeniedDesc")).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });

  it("renames it and repaints the title", async () => {
    get.mockResolvedValue(campaign());
    patch.mockResolvedValue(campaign({ name: "Last places" }));
    await render(<CampaignPage />);
    await rename("Open applications", "Last places");
    expect(patch).toHaveBeenCalledWith("/api/campaigns/7", { name: "Last places" });
    expect(getByRole(dom.container, "heading", { level: 1 }).textContent).toBe("Last places");
  });

  it("offers Restore and keeps the text when someone archived it meanwhile", async () => {
    get.mockResolvedValueOnce(campaign());
    get.mockResolvedValue(campaign({ status: "archived" }));
    patch.mockRejectedValueOnce(refusal(409, "campaign_archived"));
    await render(<CampaignPage />);
    await rename("Open applications", "Last places");
    expect(getByText(dom.container, "apiError_campaign_archived")).toBeTruthy();
    expect((field("name") as HTMLInputElement).value).toBe("Last places");

    post.mockResolvedValue(campaign());
    await click(dom.container, "button", "restore");
    expect(post).toHaveBeenCalledWith("/api/campaigns/7/restore");
    patch.mockResolvedValue(campaign({ name: "Last places" }));
    await click(dom.container, "button", "saveChanges");
    expect(getByRole(dom.container, "heading", { level: 1 }).textContent).toBe("Last places");
  });

  it("only reads for someone who cannot write", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ]);
    get.mockResolvedValue(campaign());
    await render(<CampaignPage />);
    expect(getByText(dom.container, "Fill 200 places")).toBeTruthy();
    expect(queryByText(dom.container, "campaignArchived")).toBeNull();
    expect(queryByRole(dom.container, "button", { name: "archive" })).toBeNull();
    expect(queryByRole(dom.container, "button", { name: /^(name|campaignObjective)/ })).toBeNull();
  });

  it("an archived campaign can only be restored", async () => {
    get.mockResolvedValue(campaign({ status: "archived" }));
    await render(<CampaignPage />);
    expect(getByText(dom.container, "campaignArchived")).toBeTruthy();
    expect(getByRole(dom.container, "button", { name: "restore" })).toBeTruthy();
    expect(queryByRole(dom.container, "button", { name: /^name/ })).toBeNull();
  });

  it.each(["7", "abc"])("says so when campaign %s does not exist", async (id) => {
    view.id = id;
    get.mockRejectedValue(refusal(404, "campaign_not_found"));
    await render(<CampaignPage />);
    expect(getByText(dom.container, "campaignNotFound")).toBeTruthy();
    expect(queryByRole(dom.container, "button", { name: "retry" })).toBeNull();
    expect(get).toHaveBeenCalledTimes(id === "7" ? 1 : 0);
  });

  it("offers Retry when the server failed", async () => {
    get.mockRejectedValue(new ApiError(503, "unavailable", "raw"));
    await render(<CampaignPage />);
    expect(getByRole(dom.container, "button", { name: "retry" })).toBeTruthy();
  });
});
