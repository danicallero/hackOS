import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UserProfilePage from "./page";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const state = vi.hoisted(() => ({ capabilities: new Set<string>(), requests: [] as string[] }));

vi.mock("@/hooks/use-nav-visibility", () => ({ useNavVisibility: () => () => true }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "24" }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/users/24",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/lib/session", () => ({
  useCan: (capability: string) => state.capabilities.has(capability),
  useSessionContext: () => ({
    can: (c: string) => state.capabilities.has(c),
    canAny: (...cs: string[]) => cs.some((c) => state.capabilities.has(c)),
    me: null,
  }),
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: {
    get: vi.fn(async (path: string) => {
      state.requests.push(path);
      if (path === "/api/users/24/card")
        return {
          id: 24,
          name: "Grace",
          surname: "Hopper",
          image: null,
          badgeId: "B-042",
          visibleRoleName: "Participant",
          confirmedSpot: true,
        };
      if (path === "/api/users/24/certificate-evidence")
        return { person: { name: "Grace", surname: "Hopper" }, signals: [], windows: [] };
      throw new Error(`unexpected ${path}`);
    }),
  },
}));
vi.mock("@/lib/logistics", async (original) => ({
  ...(await original<typeof import("@/lib/logistics")>()),
  logisticsApi: {
    lookupUser: vi.fn(async () => {
      state.requests.push("lookup");
      return {
        userId: 24,
        name: "Grace",
        surname: "Hopper",
        intolerances: [],
        foodIntoleranceNotes: null,
        notes: null,
        email: "grace@example.test",
        dni: "12345678Z",
        shirtSize: "M",
        confirmed: true,
        hasTicket: true,
        hasEventAccess: true,
        alreadyAccredited: false,
        currentBadge: null,
      };
    }),
    presenceTimeline: vi.fn(async () => ({ person: null, signals: [] })),
  },
}));
vi.mock("./presence-tab", () => ({ PresenceSection: () => <p>presence-section</p> }));
vi.mock("@/components/logistics/presence-timeline", () => ({
  PresenceTimeline: () => <p>evidence-timeline</p>,
}));
vi.mock("@/components/certificates/certificates-panel", () => ({
  CertificatesPanel: ({ staffUserId }: { staffUserId: number }) => (
    <p>{`certificates-${staffUserId}`}</p>
  ),
}));

describe("person record for scanning volunteers (H8, H22, H25)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    state.requests = [];
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  async function render() {
    await act(async () => root.render(<UserProfilePage />));
    await act(async () => {});
  }

  it("shows a meal volunteer the desk card, with no badge actions or private fields", async () => {
    state.capabilities = new Set(["activity:scan"]);
    await render();
    expect(container.querySelector("h1")?.textContent).toBe("Grace Hopper");
    expect(container.textContent).toContain("B-042");
    expect(container.textContent).toContain("Participant");
    expect(container.textContent).not.toContain("presenceDeniedDesc");
    expect(container.textContent).not.toContain("assignBadgeAction");
    expect(container.textContent).not.toContain("12345678Z");
    expect(state.requests).toEqual(["/api/users/24/card"]);
  });

  it("gives the accreditation desk the badge action and what it checks", async () => {
    state.capabilities = new Set(["accredit:scan"]);
    await render();
    expect(container.querySelector("h1")?.textContent).toBe("Grace Hopper");
    expect(
      [...container.querySelectorAll("button")].some(
        (button) => button.textContent === "assignBadgeAction",
      ),
    ).toBe(true);
    expect(container.textContent).toContain("12345678Z");
    expect(state.requests).toContain("lookup");
  });

  it("refuses a person without a read or scan capability", async () => {
    state.capabilities = new Set();
    await render();
    expect(container.textContent).toContain("presenceDeniedDesc");
    expect(state.requests).toEqual([]);
  });

  it("opens the certificates review of a person for presence:manage alone (#1083)", async () => {
    state.capabilities = new Set(["presence:manage"]);
    await render();
    expect(container.querySelector("h1")?.textContent).toBe("Grace Hopper");
    expect(container.textContent).toContain("evidence-timeline");
    expect(container.textContent).toContain("certificates-24");
    expect(container.textContent).not.toContain("presence-section");
    expect(container.textContent).not.toContain("presenceDeniedDesc");
    expect(state.requests).toEqual(["/api/users/24/certificate-evidence"]);
  });

  it("keeps the presence section next to certificates when presence is readable", async () => {
    state.capabilities = new Set(["presence:manage", "presence:scan"]);
    await render();
    expect(container.textContent).toContain("presence-section");
    expect(container.textContent).toContain("certificates-24");
    expect(state.requests).not.toContain("/api/users/24/certificate-evidence");
  });
});
