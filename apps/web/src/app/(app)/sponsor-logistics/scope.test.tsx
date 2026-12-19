import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  rep: false,
  held: [] as string[],
  companies: [{ id: 7, name: "Acme" }],
}));
const navigation = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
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
    me: { id: 1, isSponsorRep: session.rep },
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

import { resetServerStateForTests } from "@/lib/server-state";
import ChallengesRedirect from "../challenges/page";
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
    picker:
      container.querySelector('[role="combobox"][aria-label="colEnterprise"]')?.textContent ?? null,
  };
  act(() => root.unmount());
  return result;
}

const ALL = ["sponsorMerch", "challenges", "rsvpOverviewTitle", "sponsorScheduleTab"];

beforeEach(() => {
  session.rep = false;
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

  it("gives a member of several companies all of them, one view at a time for talks", async () => {
    session.rep = true;
    session.companies = [
      { id: 7, name: "Acme" },
      { id: 8, name: "Globex" },
    ];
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

  it("shows staff every company, also when they belong to one", async () => {
    session.held = ["sponsors:manage", "logistics:stats"];
    for (const rep of [false, true]) {
      session.rep = rep;
      expect(await open("tab=rsvp")).toMatchObject({
        views: ALL,
        content: 'rsvp {"scope":"all"}',
      });
      expect((await open("tab=schedule")).content).toBe("all-talks {}");
    }
  });

  it("keeps a member's own view where they hold no capability", async () => {
    session.rep = true;
    session.held = ["queue:admin"];
    expect((await open("tab=challenges")).content).toBe('challenges {"scope":"all"}');
    expect((await open("tab=rsvp")).content).toBe(
      'rsvp {"scope":{"companies":[{"id":7,"name":"Acme"}]}}',
    );
  });

  it("offers staff only the views their capabilities open", async () => {
    session.held = ["sponsors:manage"];
    expect(await open("tab=rsvp")).toMatchObject({
      views: ["sponsorMerch", "challenges", "sponsorScheduleTab"],
      content: 'merch {"scope":"all"}',
    });
  });

  it("refuses everybody else", async () => {
    session.held = ["schedule:read"];
    const { views, denied, content } = await open("tab=schedule");
    expect({ views, denied, content }).toEqual({ views: [], denied: true, content: undefined });
  });
});

describe("links into a view", () => {
  it("applies the company once and drops it from the address", async () => {
    session.held = ["sponsors:manage"];
    expect((await open("tab=challenges&company=4")).content).toBe(
      'challenges {"scope":"all","companyId":4}',
    );
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(
      "/sponsor-logistics?tab=challenges",
      { scroll: false },
    );
    navigation.replace.mockReset();
    await open("tab=challenges");
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it.each([
    [ChallengesRedirect, "challenges"],
    [MerchRedirect, "merch"],
  ])("keeps the old addresses, company included", async (Redirect, tab) => {
    const visit = (company?: string) => Redirect({ searchParams: Promise.resolve({ company }) });
    await expect(visit()).rejects.toThrow(new Error(`/sponsor-logistics?tab=${tab}`));
    await expect(visit("4")).rejects.toThrow(new Error(`/sponsor-logistics?tab=${tab}&company=4`));
    await expect(visit("x&y")).rejects.toThrow(new Error(`/sponsor-logistics?tab=${tab}`));
  });
});
