import { CAPABILITIES } from "@hackos/shared/capabilities";
import { getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HelpdeskPage from "./page";

const env = vi.hoisted(() => ({
  caps: [] as string[],
  eligible: true,
  loading: false,
  error: null as unknown,
  path: "/help-desk",
  search: "",
  reload: vi.fn(),
  reads: [] as string[],
}));
vi.mock("next/navigation", () => ({
  usePathname: () => env.path,
  useSearchParams: () => new URLSearchParams(env.search),
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({
    can: (cap: string) => env.caps.includes(cap),
    canAny: (...caps: string[]) => caps.some((cap) => env.caps.includes(cap)),
  }),
}));
vi.mock("@/hooks/use-own-helper-profile", () => ({
  useOwnHelperProfile: () => ({
    data: env.loading ? undefined : { eligible: env.eligible },
    loading: env.loading,
    error: env.error,
    reload: env.reload,
  }),
}));
vi.mock("@/components/common/section-navigation", () => ({
  HelpDeskSectionHeader: () => <h1>Help desk</h1>,
}));
vi.mock("./shared", () => ({
  HelpdeskLoading: () => <span>Loading</span>,
  HelpdeskError: ({ retry }: { retry: () => void }) => (
    <button type="button" onClick={retry}>
      Retry profile
    </button>
  ),
  useHelpdesk: (_key: unknown, path: string, enabled: boolean) => {
    if (enabled) env.reads.push(path);
    return { data: enabled ? { requests: [] } : undefined, refetch: env.reload };
  },
}));
vi.mock("./publish-profile-notice", () => ({
  PublishProfileNotice: () => <span>publish-notice</span>,
}));
vi.mock("./request-list", () => ({
  RequestTable: ({
    audience,
    onClaimed,
    returnHref,
    scope,
  }: {
    audience: string;
    onClaimed: () => void;
    returnHref: string;
    scope?: React.ReactNode;
  }) => (
    <div>
      {scope}
      <span>{audience}</span>
      <a href={returnHref}>Return context</a>
      <button type="button" onClick={onClaimed}>
        Claim
      </button>
    </div>
  ),
}));
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  Object.assign(env, {
    caps: [],
    eligible: true,
    loading: false,
    error: null,
    path: "/help-desk",
    search: "",
    reads: [],
  });
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/help-desk");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const render = () => act(async () => root.render(<HelpdeskPage />));
describe("unified Help desk (H64-H66)", () => {
  it("offers Help first and My requests to an eligible requester/helper without redirecting", async () => {
    env.caps = [CAPABILITIES.HELPDESK_REQUEST, CAPABILITIES.HELPDESK_OFFER];
    await render();
    expect(env.reads).toEqual(
      expect.arrayContaining([
        "/api/helpdesk/requests/mine",
        "/api/helpdesk/inbox?scope=open",
        "/api/helpdesk/inbox?scope=team",
      ]),
    );
    expect(container.querySelectorAll("[role=tab]")).toHaveLength(2);
    expect(
      getByRole(container, "tab", { name: "helpDeskHelpView" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(container.textContent).toContain("helper");
    expect(window.location.search).toBe("");
    expect(container.textContent).toContain("publish-notice");
    await act(async () =>
      userEvent.click(getByRole(container, "tab", { name: "helpDeskRequests" })),
    );
    expect(window.location.search).toBe("?tab=mine");
    expect(container.textContent).toContain("requester");
    expect(container.textContent).not.toContain("publish-notice");
  });
  it("stays on Help after claiming, where the claimed request moves to the top", async () => {
    env.caps = [CAPABILITIES.HELPDESK_REQUEST, CAPABILITIES.HELPDESK_OFFER];
    await render();
    await act(async () => userEvent.click(getByRole(container, "button", { name: "Claim" })));
    expect(env.reload).toHaveBeenCalled();
    expect(
      getByRole(container, "tab", { name: "helpDeskHelpView" }).getAttribute("aria-selected"),
    ).toBe("true");
  });
  it.each([
    "/help-desk",
    "/help-desk/inbox",
    "/help-desk/requests",
  ])("maps the legacy claims deep link on %s to Help without rewriting it", async (path) => {
    env.caps = [CAPABILITIES.HELPDESK_REQUEST, CAPABILITIES.HELPDESK_OFFER];
    env.path = path;
    env.search = "tab=claims";
    await render();
    expect(
      getByRole(container, "tab", { name: "helpDeskHelpView" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(window.location.search).toBe("");
  });
  it("follows external URL changes", async () => {
    env.caps = [CAPABILITIES.HELPDESK_REQUEST, CAPABILITIES.HELPDESK_OFFER];
    await render();
    env.search = "tab=mine";
    await render();
    expect(
      getByRole(container, "tab", { name: "helpDeskRequests" }).getAttribute("aria-selected"),
    ).toBe("true");
  });
  it("requires eligibility as well as offer capability, and recovers when eligibility loads", async () => {
    env.caps = [CAPABILITIES.HELPDESK_REQUEST, CAPABILITIES.HELPDESK_OFFER];
    env.eligible = false;
    env.search = "tab=claims";
    await render();
    expect(queryByRole(container, "tab", { name: "helpDeskHelpView" })).toBeNull();
    expect(env.reads).toEqual(["/api/helpdesk/requests/mine"]);
    env.eligible = true;
    await render();
    expect(env.reads).toContain("/api/helpdesk/inbox?scope=team");
  });
  it("does not expose request queries to a coverage-only viewer", async () => {
    env.caps = [CAPABILITIES.HELPDESK_COVERAGE];
    await render();
    expect(env.reads).toEqual([]);
  });
  it("denies callers without capabilities and exposes profile retry failures", async () => {
    await render();
    expect(container.textContent).toContain("helpDeskDeniedDesc");
    expect(env.reads).toEqual([]);
    env.caps = [CAPABILITIES.HELPDESK_OFFER];
    env.error = new Error("offline");
    await render();
    await act(async () =>
      userEvent.click(getByRole(container, "button", { name: "Retry profile" })),
    );
    expect(env.reload).toHaveBeenCalledOnce();
  });
});
