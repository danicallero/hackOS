import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  rep: false,
  soleSponsorEnterpriseId: 7 as number | null,
  held: [] as string[],
  companies: [{ id: 7, name: "Acme" }],
}));
const navigation = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("@/hooks/use-nav-visibility", () => ({ useNavVisibility: () => () => true }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  redirect: (url: string) => {
    throw new Error(url);
  },
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({
    me: {
      id: 1,
      isSponsorRep: session.rep,
      soleSponsorEnterpriseId: session.soleSponsorEnterpriseId,
    },
    can: (cap: string) => session.held.includes(cap),
    canAny: (...caps: string[]) => caps.some((cap) => session.held.includes(cap)),
  }),
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/lib/api", () => ({
  ApiError: Error,
  api: { get: vi.fn(async () => ({ enterprises: session.companies })) },
}));
const shown = vi.hoisted(
  () => (view: string) => (props: object) => `${view} ${JSON.stringify(props)}`,
);
vi.mock("../sponsor-merch/merch-sheet", () => ({ MerchSheet: shown("merch") }));
vi.mock("../challenges/challenges-sheet", () => ({ ChallengesSheet: shown("challenges") }));
vi.mock("./rsvp-tab", () => ({ RsvpTab: shown("rsvp") }));
vi.mock("../schedule/sponsor-programme", () => ({ SponsorProgramme: shown("all-talks") }));
vi.mock("../schedule/sponsor-slots-view", () => ({ SponsorScheduleTab: shown("own-talks") }));
vi.mock("./companies-tab", () => ({ default: () => "company directory" }));

import { resetServerStateForTests } from "@/lib/server-state";
import MerchRedirect from "../sponsor-merch/page";
import SponsorLogisticsLayout from "./layout";
import SponsorLogisticsPage from "./page";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

async function open(search: string) {
  navigation.search = search;
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <SponsorLogisticsLayout>
        <main>
          <SponsorLogisticsPage />
        </main>
      </SponsorLogisticsLayout>,
    ),
  );
  const result = {
    views: [...container.querySelectorAll("nav a, [role=navigation] a")].map((a) => a.textContent),
    content: container.querySelector("main")?.textContent,
    denied: container.textContent?.includes("noAccessTitle"),
    tabBarBeforeContent: (() => {
      const tabBar = container.querySelector('[data-slot="underline-nav"]');
      const main = container.querySelector("main");
      return (
        tabBar !== null &&
        main !== null &&
        (tabBar.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
      );
    })(),
    picker:
      container.querySelector('[role="combobox"][aria-label="colEnterprise"]')?.textContent ?? null,
  };
  act(() => root.unmount());
  return result;
}

/** Staff views stay in the portal when the corresponding capability is present. */
async function redirectOf(search: string) {
  navigation.search = search;
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SponsorLogisticsLayout>{null}</SponsorLogisticsLayout>));
    return null;
  } catch (error) {
    return (error as Error).message;
  } finally {
    act(() => root.unmount());
  }
}

const ALL = [
  "myEnterprise",
  "sponsorMerch",
  "challenges",
  "rsvpOverviewTitle",
  "sponsorScheduleTab",
];

beforeEach(() => {
  session.rep = false;
  session.soleSponsorEnterpriseId = 7;
  session.held = [];
  session.companies = [{ id: 7, name: "Acme" }];
  navigation.replace.mockReset();
  resetServerStateForTests();
});

describe("whose data Logistics shows (H8, H55)", () => {
  it("shows a member their own company", async () => {
    session.rep = true;
    expect(await open("tab=merch")).toMatchObject({
      views: ALL,
      content: 'merch {"scope":{"companies":[{"id":7,"name":"Acme"}]}}',
    });
    const talks = await open("tab=schedule");
    expect(talks.content).toBe('own-talks {"company":{"id":7,"name":"Acme"},"siblings":[]}');
    expect(talks.picker).toBeNull();
  });

  it("opens the company portal tab for representatives and staff", async () => {
    session.rep = true;
    expect(await open("tab=company")).toMatchObject({
      views: ALL,
      content: "company directory",
    });

    session.rep = false;
    session.held = ["sponsors:manage"];
    expect(await open("tab=company")).toMatchObject({
      views: ["companies", "sponsorMerch", "challenges", "sponsorScheduleTab"],
      content: "company directory",
      tabBarBeforeContent: true,
    });
  });

  it("gives a member of several companies all of them, one view at a time for talks", async () => {
    session.rep = true;
    session.companies = [
      { id: 7, name: "Acme" },
      { id: 8, name: "Globex" },
    ];
    session.soleSponsorEnterpriseId = null;
    const companies = JSON.stringify(session.companies);
    expect((await open("tab=rsvp")).content).toBe(`rsvp {"scope":{"companies":${companies}}}`);
    expect((await open("tab=challenges&company=8")).content).toBe(
      `challenges {"scope":{"companies":${companies}},"companyId":8}`,
    );
    const talks = await open("tab=schedule&company=8");
    expect(talks.content).toBe(
      'own-talks {"company":{"id":8,"name":"Globex"},"siblings":[{"id":7,"name":"Acme"}]}',
    );
    expect(talks.picker).toBe("Globex");
    expect((await open("tab=merch&company=99")).content).toBe(
      `merch {"scope":{"companies":${companies}}}`,
    );
  });

  it("keeps staff views in the portal and shows all companies' data", async () => {
    session.held = ["sponsors:manage", "logistics:stats"];
    for (const rep of [false, true]) {
      session.rep = rep;
      expect(await redirectOf("tab=rsvp")).toBeNull();
      expect(await redirectOf("tab=schedule")).toBeNull();
      expect(await redirectOf("tab=merch&company=4")).toBeNull();
      expect(await redirectOf("tab=challenges&company=4")).toBeNull();
      expect((await open("tab=merch&company=4")).content).toBe(
        'merch {"scope":"all","companyId":4}',
      );
      expect((await open("tab=challenges&company=4")).content).toBe(
        'challenges {"scope":"all","companyId":4}',
      );
    }
  });

  it("keeps a member's own view where their capability does not apply", async () => {
    session.rep = true;
    session.held = ["queue:admin"];
    expect((await open("tab=challenges")).content).toBe('challenges {"scope":"all"}');
    expect((await open("tab=rsvp")).content).toBe(
      'rsvp {"scope":{"companies":[{"id":7,"name":"Acme"}]}}',
    );
  });

  it("shows staff the first view they can open", async () => {
    session.held = ["sponsors:manage"];
    const result = await open("tab=rsvp");
    expect(result.views[0]).toBe("companies");
    expect(result.views).toContain("sponsorMerch");
  });

  it("refuses everybody else", async () => {
    session.held = ["schedule:read"];
    const { views, denied, content } = await open("tab=schedule");
    expect({ views, denied, content }).toEqual({ views: [], denied: true, content: undefined });
  });
});

describe("links into a view", () => {
  it("keeps the old merchandise address, company included", async () => {
    const visit = (company?: string) =>
      MerchRedirect({ searchParams: Promise.resolve({ company }) });
    await expect(visit()).rejects.toThrow(new Error("/sponsor-logistics?tab=merch"));
    await expect(visit("4")).rejects.toThrow(new Error("/sponsor-logistics?tab=merch&company=4"));
    await expect(visit("x&y")).rejects.toThrow(new Error("/sponsor-logistics?tab=merch"));
  });
});
