import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import UserProfilePage from "./page";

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
  const dom = setupReactRoot();

  beforeEach(() => {
    state.requests = [];
  });

  async function openAs(...capabilities: string[]) {
    state.capabilities = new Set(capabilities);
    await act(async () => dom.root.render(<UserProfilePage />));
    await act(async () => {});
  }

  function expectPerson({ shown, hidden }: { shown: string[]; hidden: string[] }) {
    expect(dom.container.querySelector("h1")?.textContent).toBe("Grace Hopper");
    for (const text of shown) expect(dom.container.textContent).toContain(text);
    for (const text of hidden) expect(dom.container.textContent).not.toContain(text);
  }

  it("shows a meal volunteer the desk card, with no badge actions or private fields", async () => {
    await openAs("activity:scan");
    expectPerson({
      shown: ["B-042", "Participant"],
      hidden: ["presenceDeniedDesc", "assignBadgeAction", "12345678Z"],
    });
    expect(state.requests).toEqual(["/api/users/24/card"]);
  });

  it("gives the accreditation desk the badge action and what it checks", async () => {
    await openAs("accredit:scan");
    expectPerson({ shown: ["12345678Z"], hidden: [] });
    expect(
      [...dom.container.querySelectorAll("button")].some(
        (button) => button.textContent === "assignBadgeAction",
      ),
    ).toBe(true);
    expect(state.requests).toContain("lookup");
  });

  it("refuses a person without a read or scan capability", async () => {
    await openAs();
    expect(dom.container.textContent).toContain("presenceDeniedDesc");
    expect(state.requests).toEqual([]);
  });

  it("opens the certificates review of a person for presence:manage alone (#1083)", async () => {
    await openAs("presence:manage");
    expectPerson({
      shown: ["evidence-timeline", "certificates-24"],
      hidden: ["presence-section", "presenceDeniedDesc"],
    });
    expect(state.requests).toEqual(["/api/users/24/certificate-evidence"]);
  });

  it("keeps the presence section next to certificates when presence is readable", async () => {
    await openAs("presence:manage", "presence:scan");
    expect(dom.container.textContent).toContain("presence-section");
    expect(dom.container.textContent).toContain("certificates-24");
    expect(state.requests).not.toContain("/api/users/24/certificate-evidence");
  });
});
