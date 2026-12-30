import { CAMPAIGN_OBJECTIVE_MAX_LENGTH, type Campaign } from "@hackos/shared/campaigns";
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
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
  ...overrides,
});
const page = (...items: Campaign[]) => ({ items, total: items.length });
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
  it("asks nobody's data and shows nothing without permission to read", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_WRITE]);
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "campaignsDeniedDesc")).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });

  it("lists the active campaigns, each opening its page", async () => {
    get.mockResolvedValue(page(campaign()));
    await render(<CampaignsPage />);
    expect(get.mock.calls[0][1]?.query).toEqual({ status: "active", limit: 50, offset: 0 });
    const row = getByRole(dom.container, "row", { name: /Open applications/ });
    expect(getByRole(row, "link").getAttribute("href")).toBe("/campaigns/7");
  });

  it("lists the archived ones in their own view", async () => {
    view.search = "view=archived";
    get.mockResolvedValue(page());
    await render(<CampaignsPage />);
    expect(get.mock.calls[0][1]?.query).toMatchObject({ status: "archived" });
    expect(getByText(dom.container, "noArchivedCampaigns")).toBeTruthy();
    expect(getAllByRole(dom.container, "button", { name: "createCampaign" })).toHaveLength(1);
  });

  it("gives a reader the list without any way to change it", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ]);
    get.mockResolvedValue(page(campaign()));
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "Open applications")).toBeTruthy();
    expect(queryByRole(dom.container, "button", { name: "createCampaign" })).toBeNull();
    expect(queryByRole(dom.container, "button", { name: /rowActionsAria/ })).toBeNull();
  });

  it("archives at once and undoes it", async () => {
    get.mockResolvedValue(page(campaign()));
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
    get.mockResolvedValue(page(campaign()));
    await act(async () => options.undo());
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/7/restore");
    expect(getByText(dom.container, "Open applications")).toBeTruthy();
  });

  it("steps back when the page it was on no longer exists", async () => {
    window.sessionStorage.setItem("campaigns-active:offset", "50");
    get.mockImplementation((async (_path: string, options: { query: { offset: number } }) =>
      options.query.offset === 0
        ? { items: [campaign()], total: 50 }
        : { items: [], total: 50 }) as typeof api.get);
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "Open applications")).toBeTruthy();
  });

  it("says the list did not load and reads it again on Retry", async () => {
    get.mockRejectedValueOnce(new ApiError(503, "unavailable", "raw"));
    await render(<CampaignsPage />);
    expect(getByText(dom.container, "couldNotLoadCampaigns")).toBeTruthy();
    expect(queryByText(dom.container, "noActiveCampaigns")).toBeNull();
    get.mockResolvedValue(page(campaign()));
    await click(dom.container, "button", "retry");
    expect(getByText(dom.container, "Open applications")).toBeTruthy();
  });
});

describe("creating a campaign (#1420)", () => {
  beforeEach(async () => {
    get.mockResolvedValue(page(campaign()));
    await render(<CampaignsPage />);
    await click(dom.container, "button", "createCampaign");
  });

  it("asks for a name before calling the API", async () => {
    await type(field("name"), "   ");
    await click(document.body, "button", "createCampaign");
    expect(getByRole(document.body, "alert").textContent).toBe("fieldRequired");
    expect(post).not.toHaveBeenCalled();
  });

  it("creates it once however many times it is submitted, then opens it", async () => {
    let finish = (_created: Campaign) => {};
    post.mockReturnValue(new Promise((resolve) => (finish = resolve as typeof finish)));
    await type(field("name"), " Sponsors{Enter}{Enter}");
    await act(async () => finish(campaign({ id: 9 })));
    expect(post.mock.calls).toEqual([["/api/campaigns", { name: "Sponsors", objective: null }]]);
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
    await click(document.body, "button", "createCampaign");
    expect(objective.value).toBe(text);
    expect(objective.getAttribute("aria-invalid")).toBe("true");
    expect(post).not.toHaveBeenCalled();
  });

  it("keeps the text when it fails, and when the panel is closed", async () => {
    post.mockRejectedValue(refusal(409, "edition_closed"));
    await type(field("name"), "Sponsors");
    await type(field("campaignObjective"), "Ten talks");
    await click(document.body, "button", "createCampaign");
    expect(getByText(document.body, "apiError_edition_closed")).toBeTruthy();
    await click(document.body, "button", "cancel");
    await click(dom.container, "button", "createCampaign");
    expect((field("name") as HTMLInputElement).value).toBe("Sponsors");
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
