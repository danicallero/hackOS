import type { Campaign, CampaignOutgoing, CampaignSummary } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { getByRole, getByText, queryByRole, queryByText } from "@testing-library/dom";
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
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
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
vi.mock("@/lib/i18n", () => import("@/test/i18n-keys-mock"));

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
  plannedOn: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  campaign: { id: 7, name: "Open applications" },
  network: null,
  outAt: null,
  ...overrides,
});
const page = <Item,>(...items: Item[]) => ({ items, total: items.length });
const refusal = (status: number, code: string) => new ApiError(status, "conflict", "raw", { code });

const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const remove = vi.mocked(api.delete);
const dom = setupReactRoot();
let user: ReturnType<typeof userEvent.setup>;

const render = (element: React.ReactNode) => act(async () => dom.root.render(element));
const click = (scope: HTMLElement, role: string, name: string | RegExp) =>
  act(async () => user.click(getByRole(scope, role, { name })));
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

describe("the list of everything (#1420)", () => {
  beforeEach(() => {
    view.search = "view=list";
  });
  const shown = () =>
    get.mock.calls.filter(([path]) => path === "/api/campaigns/deliveries").at(-1)?.[1]?.query;

  it("asks nobody's data and shows nothing without permission to read", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_WRITE]);
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "campaignsDeniedDesc")).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });

  it("has what has a day and what has none, and cancels only what was approved and has not left", async () => {
    const send = { status: "finished", startedAt: "2026-12-01T10:00:00.000Z" } as const;
    get.mockResolvedValue(
      page(
        outgoing({ plannedOn: "2027-01-14", status: "approved" }),
        outgoing({ id: 6, name: "Sent", send }),
      ),
    );
    await render(<CampaignsPage />);
    expect(shown()).toEqual({ dated: "any", archived: false, limit: 50, offset: 0 });
    const link = getByRole(dom.container, "link", { name: /^Doors open/ });
    expect(link.getAttribute("href")).toBe("/campaigns/7/deliveries/5");
    expect(getByRole(dom.container, "row", { name: /^Doors open/ }).textContent).toContain(
      "14 Jan 2027",
    );
    expect(queryByRole(dom.container, "button", { name: "rowActionsAria Sent" })).toBeNull();
    await click(dom.container, "button", "rowActionsAria Doors open");
    await click(document.body, "menuitem", "campaignEmailCancel");
    post.mockResolvedValue(outgoing({ status: "canceled" }));
    await click(getByRole(document.body, "alertdialog"), "button", "campaignEmailCancel");
    expect(post.mock.calls[0]?.[0]).toBe("/api/campaigns/7/deliveries/5/cancel");
  });

  it.each(["draft", "canceled"] as const)("deletes a %s one after asking", async (status) => {
    get.mockResolvedValue(page(outgoing({ status })));
    await render(<CampaignsPage />);
    await click(dom.container, "button", "rowActionsAria Doors open");
    expect(queryByRole(document.body, "menuitem", { name: "campaignEmailCancel" })).toBeNull();
    await click(document.body, "menuitem", "deleteAction");
    expect(remove).not.toHaveBeenCalled();
    get.mockResolvedValue(page());
    await click(getByRole(document.body, "alertdialog"), "button", "deleteAction");
    expect(remove.mock.calls).toEqual([["/api/campaigns/7/deliveries/5"]]);
    expect(toast.success).toHaveBeenCalledWith("campaignEmailWasDeleted");
    expect(getByText(dom.container, "noCampaignDeliveries")).toBeTruthy();
  });

  it("restores what is archived, templates too", async () => {
    get.mockImplementation((async (path: string) =>
      path === "/api/campaigns/7"
        ? campaign({ status: "archived" })
        : page(outgoing())) as typeof api.get);
    await render(<CampaignsPage />);
    await click(dom.container, "button", "filtersLabel");
    act(() => getByRole(document.body, "menuitem", { name: /^statusColumn/ }).focus());
    await act(async () => user.keyboard("{ArrowRight}{ArrowDown}{Enter}"));
    await vi.waitFor(() => expect(shown()).toMatchObject({ archived: true, template: "any" }));
    post.mockResolvedValue(campaign());
    await click(dom.container, "button", "rowActionsAria Doors open");
    await click(document.body, "menuitem", "restore");
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/7/restore");
  });

  it("finds by name in the API, and offers to clear what hides everything", async () => {
    get.mockResolvedValue(page());
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "noCampaignDeliveries")).toBeTruthy();
    const field = getByRole(dom.container, "searchbox", { name: "searchCampaignOutgoing" });
    await act(async () => user.type(field, "doors"));
    await vi.waitFor(() => expect(shown()).toMatchObject({ q: "doors", offset: 0 }));
    expect(queryByText(dom.container, "noCampaignDeliveries")).toBeNull();
    await click(dom.container, "button", "clearFilters");
    expect(field).toHaveProperty("value", "");
    expect(getByText(dom.container, "noCampaignDeliveries")).toBeTruthy();
  });

  it("lists the designs there are", async () => {
    view.search = "view=designs";
    const piece = { id: 3, campaignId: 7, name: "Poster", templateId: "design", languages: ["en"] };
    get.mockImplementation((async (path: string) =>
      path === "/api/campaigns/pieces"
        ? page({ ...piece, updatedAt: "2026-12-01T10:00:00.000Z" })
        : page()) as typeof api.get);
    await render(<CampaignsPage />);
    const link = getByRole(dom.container, "link", { name: /^Poster/ });
    expect(link.getAttribute("href")).toBe("/campaigns/7/pieces/3");
    expect(get.mock.calls.at(-1)?.[1]?.query).toMatchObject({ template: false });
  });

  it("gives a reader the list without any way to change it", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ]);
    get.mockResolvedValue(page(outgoing()));
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "Doors open")).toBeTruthy();
    expect(queryByRole(dom.container, "button", { name: "create" })).toBeNull();
    expect(queryByRole(dom.container, "button", { name: /rowActionsAria/ })).toBeNull();
  });

  it("says it did not load and reads it again on Retry", async () => {
    get.mockRejectedValueOnce(new ApiError(503, "unavailable", "raw"));
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "couldNotLoadCampaignDeliveries")).toBeTruthy();
    expect(queryByText(dom.container, "noCampaignDeliveries")).toBeNull();
    get.mockResolvedValue(page(outgoing()));
    await click(dom.container, "button", "retry");
    expect(getByText(dom.container, "Doors open")).toBeTruthy();
  });
});

describe("campaign calendar (#1420)", () => {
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
    await click(dom.container, "button", "filtersLabel");
    await click(document.body, "menuitemradio", "campaignPosts");
    expect(queries().slice(-2)).toMatchObject([{ kind: "social" }, { kind: "social" }]);
  });

  it("says in words what went wrong, before the rest of its day, and folds what does not fit", async () => {
    const outAt = new Date().toISOString();
    const failed = { status: "failed", at: outAt, revision: 1, error: "down", finishedAt: outAt };
    const four = [1, 2, 3, 4].map((id) => outgoing({ id, name: `Mail ${id}`, outAt }));
    const last = {
      ...four[3],
      status: "approved",
      scheduledSend: failed,
    } as unknown as CampaignOutgoing;
    serve([...four.slice(0, 3), last], []);
    await render(<CampaignsPage />);
    const cell = getByRole(dom.container, "cell", { name: /Mail 1/ });
    const names = () => [...cell.querySelectorAll("a")].map(({ textContent }) => textContent);
    expect(names()).toHaveLength(3);
    expect(names()[0]).toMatch(/Mail 4.*campaignScheduleNotSent/);
    await click(cell, "button", /^campaignMoreOnDay 1/);
    expect(names()).toHaveLength(4);
    await click(cell, "button", /^showLess/);
    expect(names()).toHaveLength(3);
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

  it("puts what is only planned on its day, and creates on the day somebody chooses", async () => {
    const now = new Date();
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 10))
      .toISOString()
      .slice(0, 10);
    serve([outgoing({ plannedOn: day })], []);
    await render(<CampaignsPage />);
    if (!dom.container.querySelector(`time[datetime="${day}"]`)) {
      await click(dom.container, "button", "nextMonth");
    }
    const cell = dom.container.querySelector(`td:has(time[datetime="${day}"])`) as HTMLElement;
    expect(getByRole(cell, "link").textContent).toContain("campaignDeliveryDraft");
    await click(cell, "button", /^campaignCreateOn/);
    post.mockResolvedValue({ id: 4, campaignId: 9 });
    await click(getByRole(document.body, "dialog"), "button", "create");
    expect(post.mock.calls).toEqual([
      [
        "/api/campaigns/deliveries",
        { kind: "email", name: "campaignUntitledEmail", plannedOn: day },
      ],
    ]);
    expect(view.push).toHaveBeenCalledWith("/campaigns/9/deliveries/4");
  });

  it("offers nothing to create on a day that is over, nor to a reader", async () => {
    serve([], []);
    await render(<CampaignsPage />);
    await click(dom.container, "button", "previousMonth");
    await click(dom.container, "button", "previousMonth");
    expect(queryByRole(dom.container, "button", { name: /^campaignCreateOn/ })).toBeNull();
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ]);
    await render(<CampaignsPage key="reader" />);
    await click(dom.container, "button", "nextMonth");
    expect(queryByRole(dom.container, "button", { name: /^campaignCreateOn/ })).toBeNull();
  });
});

describe("creating an email or a post (#1420)", () => {
  const template = summary({ id: 3, name: "Happy New Year", isTemplate: true, emails: 2 });
  let templates: CampaignSummary[];
  let left: boolean;
  let copied: number;
  beforeEach(() => {
    templates = [template];
    left = false;
    copied = 1;
    get.mockImplementation((async (path: string) => {
      if (path === "/api/campaigns/starters")
        return { items: [{ starter: "new_year", campaignId: left ? null : 3 }] };
      if (path === "/api/campaigns") return page(...templates);
      if (path === "/api/campaigns/3/deliveries")
        return page(outgoing({ name: "With a place" }), outgoing({ id: 6, name: "The rest" }));
      if (path === "/api/campaigns/3/deliveries/5")
        return { ...outgoing(), items: [], email: {}, audience: null, problems: [] };
      if (path === "/api/campaigns/9/deliveries")
        return page(...Array.from({ length: copied }, (_, id) => outgoing({ id: id + 40 })));
      if (path === "/api/campaigns/email-starts/place_reminder/preview")
        return { language: "en", subject: "Still coming?", html: "<p>Hi</p>", images: [] };
      return page();
    }) as typeof api.get);
  });
  const dialog = () => getByRole(document.body, "dialog");
  const openDialog = async () => {
    await render(<CampaignsPage />);
    await click(dom.container, "button", "create");
  };

  it("starts blank, once however many times it is submitted", async () => {
    await openDialog();
    await click(dialog(), "radio", "campaignDeliverySocial");
    let finish = (_created: unknown) => {};
    post.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await click(dialog(), "button", "create");
    await act(async () => void dialog().querySelector("form")?.requestSubmit());
    await act(async () => finish({ id: 4, campaignId: 9 }));
    expect(post.mock.calls).toEqual([
      ["/api/campaigns/deliveries", { kind: "social", name: "campaignUntitledPost" }],
    ]);
    expect(view.push).toHaveBeenCalledWith("/campaigns/9/deliveries/4");
  });

  it("shows what a template has before creating anything, and says how many it creates", async () => {
    await openDialog();
    await click(dialog(), "radio", "Happy New Year");
    getByRole(dialog(), "group", { name: "campaignTemplateHas 2" });
    getByRole(dialog(), "radio", { name: "With a place" });
    expect(post).not.toHaveBeenCalled();
    copied = 2;
    post.mockResolvedValue(campaign({ id: 9 }));
    await click(dialog(), "button", "create");
    expect(post.mock.calls).toEqual([
      ["/api/campaigns/3/copy", { name: "Happy New Year", isTemplate: false }],
    ]);
    expect(view.push).not.toHaveBeenCalled();
    expect(vi.mocked(toast.success).mock.calls[0]?.[0]).toBe("campaignCreatedSeveral 2");
  });

  it("opens the only one a template creates", async () => {
    await openDialog();
    await click(dialog(), "radio", "Happy New Year");
    post.mockResolvedValue(campaign({ id: 9 }));
    await click(dialog(), "button", "create");
    expect(view.push).toHaveBeenCalledWith("/campaigns/9/deliveries/40");
  });

  it("prepares a ready-made one to look at it, also after a failure", async () => {
    left = true;
    templates = [];
    await openDialog();
    post.mockRejectedValueOnce(refusal(409, "edition_closed"));
    await click(dialog(), "radio", "campaignStarter_new_year");
    expect(getByText(dialog(), "apiError_edition_closed")).toBeTruthy();
    post.mockResolvedValueOnce(template);
    left = false;
    templates = [template];
    await click(dialog(), "radio", "campaignStarter_new_year");
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/starters/new_year");
    const chosen = getByRole(dialog(), "radio", { name: "Happy New Year" }) as HTMLInputElement;
    expect(chosen.checked).toBe(true);
  });

  it("shows the reminder to give the place back, only to who can see applications", async () => {
    await openDialog();
    expect(queryByRole(dialog(), "radio", { name: "newCampaignPlaceReminder" })).toBeNull();
    await click(dialog(), "button", "cancel");
    view.caps.add(CAPABILITIES.APPLICATIONS_REVIEW);
    await render(<CampaignsPage key="again" />);
    await click(dom.container, "button", "create");
    await click(dialog(), "radio", "newCampaignPlaceReminder");
    expect(getByText(dialog(), "Still coming?")).toBeTruthy();
    post.mockResolvedValue({ id: 4, campaignId: 9 });
    await click(dialog(), "button", "create");
    expect(post.mock.calls[0]?.[1]).toEqual({
      ...{ kind: "email", name: "campaignPlaceReminderName", startFrom: "place_reminder" },
    });
  });
});

describe("templates (#1420)", () => {
  it("lists them to change them, and archives one", async () => {
    view.search = "view=templates";
    get.mockImplementation((async (path: string) => {
      if (path === "/api/campaigns/starters")
        return { items: [{ starter: "new_year", campaignId: 7 }] };
      if (path === "/api/campaigns/7") return campaign({ isTemplate: true });
      return path === "/api/campaigns/deliveries" ? page(outgoing()) : page();
    }) as typeof api.get);
    await render(<CampaignsPage />);
    const link = getByRole(dom.container, "link", { name: /^Doors open/ });
    expect(link.getAttribute("href")).toBe("/campaigns/7/deliveries/5");
    expect(queryByText(dom.container, "campaignStarters")).toBeNull();
    post.mockResolvedValue(campaign({ isTemplate: true, status: "archived" }));
    await click(dom.container, "button", "rowActionsAria Doors open");
    await click(document.body, "menuitem", "archive");
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/7/archive");

    await click(dom.container, "button", "rowActionsAria Doors open");
    await click(document.body, "menuitem", "deleteAction");
    const dialog = getByRole(document.body, "alertdialog", {
      name: "campaignFileDeleteTitle Open applications",
    });
    expect(getByText(dialog, "campaignTemplateDeleteDesc")).toBeTruthy();
    await click(dialog, "button", "deleteAction");
    expect(remove.mock.calls).toEqual([["/api/campaigns/7"]]);
  });
});

describe("the files of an email or a post (#1420)", () => {
  it("asks nobody's data without permission to read", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_WRITE]);
    await render(<CampaignPage />);
    expect(getByText(dom.container, "campaignsDeniedDesc")).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });

  it("can only be restored while it is archived", async () => {
    get.mockImplementation((async (path: string) =>
      path === "/api/campaigns/7" ? campaign({ status: "archived" }) : page()) as typeof api.get);
    await render(<CampaignPage />);
    expect(getByText(dom.container, "campaignArchived")).toBeTruthy();
    post.mockResolvedValue(campaign());
    await click(dom.container, "button", "restore");
    expect(post).toHaveBeenCalledWith("/api/campaigns/7/restore");
    expect(queryByText(dom.container, "campaignArchived")).toBeNull();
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
