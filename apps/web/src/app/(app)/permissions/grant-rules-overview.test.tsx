import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import type { RoleGrantRule } from "@/lib/types";
import { GrantRulesOverview } from "./grant-rules-overview";

// H8: the Rules view of the roles list; each rule opens its own role's Rules view.

const rules: RoleGrantRule[] = [
  {
    id: 1,
    roleId: 42,
    roleName: "Organizer",
    triggerEvent: null,
    sourceRoleId: 7,
    sourceRoleName: "Event Director",
    action: "grant",
    enabled: true,
    enterpriseId: null,
    enterpriseName: "José Labs",
  },
  {
    id: 2,
    roleId: 9,
    roleName: "Sponsor",
    triggerEvent: "sponsor.enterprise_linked",
    sourceRoleId: null,
    sourceRoleName: null,
    action: "grant",
    enabled: true,
    enterpriseId: null,
    enterpriseName: null,
  },
];

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(() => Promise.resolve(rules)),
  },
  ApiError: class ApiError extends Error {},
}));

// Mimics the real catalog entry ("{roleName} is assigned") closely enough
// to exercise interpolation without importing the JSON locale; every other
// key just echoes back so assertions can match on the raw key.
const t = (key: string, values?: Record<string, string | number>) => {
  const template = key === "triggerSourceRoleAssigned" ? "{roleName} is assigned" : key;
  return values
    ? Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), template)
    : template;
};
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

// jsdom has no ResizeObserver; radix-ui's internal size hook uses one.
class StubResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as typeof globalThis & { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
  StubResizeObserver as unknown as typeof ResizeObserver;

describe("GrantRulesOverview row navigation", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    resetServerStateForTests();
    vi.mocked(api.get).mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    await act(async () => {
      root.render(<GrantRulesOverview />);
    });
    // Flush the load() effect's api.get promise.
    await act(async () => {
      await Promise.resolve();
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("reuses the settled rule list across remounts (#1503)", async () => {
    act(() => root.unmount());
    root = createRoot(container);
    await act(async () => {
      root.render(<GrantRulesOverview />);
    });
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("names the grant-rule search independently of its placeholder", () => {
    const input = document.querySelector<HTMLInputElement>('input[type="search"]');
    expect(input?.labels?.[0]?.textContent).toBe("allGrantRulesSearchPlaceholder");
  });

  it("searches rule fields without case or accent sensitivity", async () => {
    const input = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    const user = userEvent.setup();
    await act(async () => user.type(input, "JOSE"));
    expect(document.body.textContent).toContain("José Labs");
    expect(document.querySelectorAll("ul > li")).toHaveLength(1);
  });

  it("links each rule to its own role's Rules view", () => {
    const links = [...document.body.querySelectorAll("a")];
    const eventDirectorRow = links.find((a) => a.textContent?.includes("Event Director"));
    expect(eventDirectorRow?.getAttribute("href")).toBe("/permissions/42?tab=grantRules");
  });

  it("renders a role-assignment-triggered rule's label from its source role, not a raw trigger_event", () => {
    expect(document.body.textContent).toContain("Event Director is assigned");
  });

  it("still renders a domain trigger_event rule's translated label", () => {
    expect(document.body.textContent).toContain("triggerEventSponsorEnterpriseLinked");
  });
});
