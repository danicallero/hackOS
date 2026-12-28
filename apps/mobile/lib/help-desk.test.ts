import { CAPABILITIES } from "@hackos/shared/capabilities";
import helpDeskEn from "@hackos/shared/locales/en/mobile.json";
import helpDeskEs from "@hackos/shared/locales/es/mobile.json";
import helpDeskGl from "@hackos/shared/locales/gl/mobile.json";
import { apiFetch } from "./api";
import { apiMutation } from "./api-mutation";
import { setEventTimeZone } from "./event-time";
import {
  canBrowseHelpDesk,
  clockRange,
  filterRequests,
  sortRequests,
  toolbarInset,
} from "./help-desk";

jest.mock("./api", () => ({ apiFetch: jest.fn() }));
describe("help desk boundaries (H61–H67)", () => {
  it("sends body-less actions without a JSON content type (H64, H66)", async () => {
    // The API rejects an empty body declared as JSON, which broke cancel, release and resolve.
    await apiMutation("/api/helpdesk/requests/3/cancel");
    expect(apiFetch).toHaveBeenLastCalledWith("/api/helpdesk/requests/3/cancel", {
      method: "POST",
    });
    await apiMutation("/api/helpdesk/requests/3/claim", { mode: "on_my_way" });
    expect(apiFetch).toHaveBeenLastCalledWith("/api/helpdesk/requests/3/claim", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "on_my_way" }),
    });
  });
  it("combines capabilities without granting access from a display role", () => {
    expect(canBrowseHelpDesk([])).toBe(false);
    expect(canBrowseHelpDesk([CAPABILITIES.HELPDESK_MANAGE])).toBe(false);
    for (const capability of [
      CAPABILITIES.ADMIN_ALL,
      CAPABILITIES.HELPDESK_REQUEST,
      CAPABILITIES.HELPDESK_OFFER,
      CAPABILITIES.HELPDESK_COVERAGE,
    ]) {
      expect(canBrowseHelpDesk([capability])).toBe(true);
    }
  });
  it("ships the same complete copy in Spanish, Galician and English", () => {
    expect(Object.keys(helpDeskEs).sort()).toEqual(Object.keys(helpDeskEn).sort());
    expect(Object.keys(helpDeskGl).sort()).toEqual(Object.keys(helpDeskEn).sort());
    for (const dictionary of [helpDeskEn, helpDeskEs, helpDeskGl]) {
      const help = Object.entries(dictionary).filter(([key]) => key.startsWith("help"));
      expect(help.length).toBeGreaterThan(40);
      expect(help.every(([, value]) => String(value).trim().length > 0)).toBe(true);
    }
  });
});

describe("filterHelpers (H63)", () => {
  const card = (
    userId: number,
    name: string,
    kind: "mentor" | "sponsor" | "staff",
    topics: number[],
  ) =>
    ({
      userId,
      displayName: name,
      kind,
      topics: topics.map((id) => ({ id, name: `T${id}` })),
    }) as unknown as import("@/lib/help-desk").HelperCard;
  const list = [
    card(1, "Ada", "mentor", [1]),
    card(2, "Bo", "sponsor", [1, 2]),
    card(3, "Cy", "staff", []),
  ];
  it("combines roles, categories and search", () => {
    const { filterHelpers } = require("./help-desk");
    expect(filterHelpers(list, { query: "", kinds: [], topicIds: [] })).toHaveLength(3);
    expect(
      filterHelpers(list, { query: "", kinds: ["mentor", "sponsor"], topicIds: [] }),
    ).toHaveLength(2);
    expect(
      filterHelpers(list, { query: "", kinds: [], topicIds: [2] }).map(
        (h: { userId: number }) => h.userId,
      ),
    ).toEqual([2]);
    expect(
      filterHelpers(list, { query: "t1", kinds: ["sponsor"], topicIds: [1] }).map(
        (h: { userId: number }) => h.userId,
      ),
    ).toEqual([2]);
    expect(filterHelpers(list, { query: "zz", kinds: [], topicIds: [] })).toEqual([]);
  });
});

it("reads midnight as the end of the day it closes (H62)", () => {
  setEventTimeZone("Europe/Madrid");
  const evening = (endsAt: string) =>
    clockRange({ startsAt: "2026-11-28T19:00:00.000Z", endsAt }, "en");
  expect(evening("2026-11-28T23:00:00.000Z")).not.toMatch(/Sun/);
  expect(evening("2026-11-28T23:30:00.000Z")).toMatch(/Sun/);
});

describe("request queue sort and filter", () => {
  const request = (
    id: number,
    createdAt: string,
    status: string,
    challenge: [number, string] | null,
  ) =>
    ({
      id,
      createdAt,
      status,
      challenge: challenge ? { id: challenge[0], name: challenge[1] } : null,
    }) as never;
  const list = [
    request(1, "2027-02-20T09:00:00Z", "open", [2, "Best API"]),
    request(2, "2027-02-20T11:00:00Z", "resolved", null),
    request(3, "2027-02-20T10:00:00Z", "claimed", [1, "Accessibility"]),
  ];
  const ids = (requests: { id: number }[]) => requests.map((item) => item.id);
  it("sorts newest and oldest, and keeps server order by default", () => {
    expect(ids(sortRequests(list, null))).toEqual([1, 2, 3]);
    expect(ids(sortRequests(list, "newest"))).toEqual([2, 3, 1]);
    expect(ids(sortRequests(list, "oldest"))).toEqual([1, 3, 2]);
  });
  it("filters by status and challenge together", () => {
    expect(ids(filterRequests(list, { statuses: ["open", "claimed"], challengeIds: [] }))).toEqual([
      1, 3,
    ]);
    expect(ids(filterRequests(list, { statuses: [], challengeIds: [1] }))).toEqual([3]);
    expect(ids(filterRequests(list, { statuses: ["resolved"], challengeIds: [1] }))).toEqual([]);
  });
});

describe("toolbarInset (H64)", () => {
  it("grows with each icon and the measured label", () => {
    expect(toolbarInset({ icons: 0, labelWidth: 0 })).toBeLessThan(
      toolbarInset({ icons: 1, labelWidth: 0 }),
    );
    expect(toolbarInset({ icons: 2, labelWidth: 0 })).toBeLessThan(
      toolbarInset({ icons: 2, labelWidth: 40 }),
    );
    expect(toolbarInset({ icons: 1, labelWidth: 60 })).toBeGreaterThan(
      toolbarInset({ icons: 1, labelWidth: 40 }),
    );
  });
});
