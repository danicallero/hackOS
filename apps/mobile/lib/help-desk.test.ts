import { CAPABILITIES } from "@hackos/shared/capabilities";
import helpDeskEn from "@hackos/shared/locales/en/mobile.json";
import helpDeskEs from "@hackos/shared/locales/es/mobile.json";
import helpDeskGl from "@hackos/shared/locales/gl/mobile.json";
import { apiFetch } from "./api";
import { setEventTimeZone } from "./event-time";
import {
  askedLabel,
  canBrowseHelpDesk,
  clockRange,
  dayPieces,
  filterRequests,
  helpMutation,
  minuteAt,
  minuteNow,
  minutesBefore,
  overviewDays,
  planDays,
  slotInterval,
  sortRequests,
  toolbarInset,
} from "./help-desk";

jest.mock("./api", () => ({ apiFetch: jest.fn() }));
describe("help desk boundaries (H61–H67)", () => {
  it("sends body-less actions without a JSON content type (H64, H66)", async () => {
    // The API rejects an empty body declared as JSON, which broke cancel, release and resolve.
    await helpMutation("/api/helpdesk/requests/3/cancel");
    expect(apiFetch).toHaveBeenLastCalledWith("/api/helpdesk/requests/3/cancel", {
      method: "POST",
    });
    await helpMutation("/api/helpdesk/requests/3/claim", { mode: "on_my_way" });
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

describe("planDays (H62)", () => {
  const window = { startsAt: "2026-11-27T09:00:00.000Z", endsAt: "2026-11-29T15:00:00.000Z" };
  it("lists every hacking day with its stated ranges", () => {
    const days = planDays(
      window,
      [{ startsAt: "2026-11-28T10:00:00.000Z", endsAt: "2026-11-28T12:00:00.000Z" }],
      "en",
    );
    expect(days.map((day) => day.key)).toEqual(["2026-11-27", "2026-11-28", "2026-11-29"]);
    expect(days.map((day) => day.ranges.length)).toEqual([0, 1, 0]);
  });
  it("includes the last day when the event ends earlier in the day than it starts", () => {
    const days = planDays(
      { startsAt: "2026-11-27T19:00:00.000Z", endsAt: "2026-11-28T15:00:00.000Z" },
      [],
      "en",
    );
    expect(days.map((day) => day.key)).toEqual(["2026-11-27", "2026-11-28"]);
  });
  it("keeps a day outside the window that holds a range, and works without a window", () => {
    const days = planDays(
      null,
      [{ startsAt: "2026-12-01T10:00:00.000Z", endsAt: "2026-12-01T11:00:00.000Z" }],
      "en",
    );
    expect(days.map((day) => day.key)).toEqual(["2026-12-01"]);
  });
});

describe("availability timeline (H62)", () => {
  const zone = "Europe/Madrid";
  it("draws a stretch crossing midnight on both day lines", () => {
    // 23:00 on the 27th to 02:00 on the 28th, Madrid time (UTC+1).
    const night = { startsAt: "2026-11-27T22:00:00.000Z", endsAt: "2026-11-28T01:00:00.000Z" };
    const morning = { startsAt: "2026-11-27T09:00:00.000Z", endsAt: "2026-11-27T11:00:00.000Z" };
    expect(dayPieces([night, morning], "2026-11-27", zone)).toEqual([
      { index: 1, interval: morning, start: 600, end: 720, fromPrev: false, toNext: false },
      { index: 0, interval: night, start: 1380, end: 1440, fromPrev: false, toNext: true },
    ]);
    expect(dayPieces([night, morning], "2026-11-28", zone)).toEqual([
      { index: 0, interval: night, start: 0, end: 120, fromPrev: true, toNext: false },
    ]);
    expect(dayPieces([night], "2026-11-29", zone)).toEqual([]);
  });
  it("names the day an overnight stretch ends on and gives it a line of its own", () => {
    setEventTimeZone(zone);
    const night = { startsAt: "2026-11-27T12:30:00.000Z", endsAt: "2026-11-28T09:00:00.000Z" };
    expect(clockRange(night, "en")).toMatch(/Sat/);
    expect(clockRange({ ...night, endsAt: "2026-11-27T20:00:00.000Z" }, "en")).not.toMatch(/Sat/);
    expect(overviewDays([night], "en").map((day) => [day.key, day.ranges.length])).toEqual([
      ["2026-11-27", 1],
      ["2026-11-28", 0],
    ]);
    const untilMidnight = {
      startsAt: "2026-11-27T12:30:00.000Z",
      endsAt: "2026-11-27T23:00:00.000Z",
    };
    expect(overviewDays([untilMidnight], "en")).toHaveLength(1);
  });
  it("places now on today's line only", () => {
    const noon = Date.parse("2026-11-27T11:00:00.000Z"); // 12:00 in Madrid
    expect(minuteNow("2026-11-27", noon, zone)).toBe(720);
    expect(minuteNow("2026-11-26", noon, zone)).toBeNull();
    expect(minuteNow("2026-11-28", noon, zone)).toBeNull();
  });
  it("dims only the time before hacking starts", () => {
    const hacking = "2026-11-27T19:00:00.000Z"; // 20:00 in Madrid
    expect(minutesBefore("2026-11-27", hacking, zone)).toBe(1200);
    expect(minutesBefore("2026-11-28", hacking, zone)).toBe(0);
    expect(minutesBefore("2026-11-27", null, zone)).toBe(0);
  });
  it("snaps a touch to the half hour it falls in", () => {
    expect(minuteAt(0, 240)).toBe(0);
    expect(minuteAt(125, 240)).toBe(750);
    expect(minuteAt(999, 240)).toBe(1440);
    expect(minuteAt(10, 0)).toBe(0);
  });
  it("starts a touched stretch after hacking begins and before the next one", () => {
    const hacking = "2026-11-27T19:00:00.000Z";
    expect(slotInterval("2026-11-27", 600, [], hacking, zone)).toEqual({
      startsAt: hacking,
      endsAt: "2026-11-27T21:00:00.000Z",
    });
    const next = { startsAt: "2026-11-28T10:00:00.000Z", endsAt: "2026-11-28T12:00:00.000Z" };
    expect(slotInterval("2026-11-28", 600, [next], hacking, zone)).toEqual({
      startsAt: "2026-11-28T09:00:00.000Z",
      endsAt: "2026-11-28T10:00:00.000Z",
    });
  });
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
  it("sorts newest, oldest and by challenge with unassigned last, and keeps server order by default", () => {
    expect(ids(sortRequests(list, null))).toEqual([1, 2, 3]);
    expect(ids(sortRequests(list, "newest"))).toEqual([2, 3, 1]);
    expect(ids(sortRequests(list, "oldest"))).toEqual([1, 3, 2]);
    expect(ids(sortRequests(list, "challenge"))).toEqual([3, 1, 2]);
  });
  it("filters by status and challenge together", () => {
    expect(ids(filterRequests(list, { statuses: ["open", "claimed"], challengeIds: [] }))).toEqual([
      1, 3,
    ]);
    expect(ids(filterRequests(list, { statuses: [], challengeIds: [1] }))).toEqual([3]);
    expect(ids(filterRequests(list, { statuses: ["resolved"], challengeIds: [1] }))).toEqual([]);
  });
});

describe("askedLabel and toolbarInset (H64)", () => {
  const t = (key: string, vars?: Record<string, string>) =>
    vars ? `${key}:${Object.values(vars).join()}` : key;
  const at = (minutes: number) =>
    new Date(Date.parse("2026-11-27T12:00:00Z") - minutes * 60_000).toISOString();
  const now = Date.parse("2026-11-27T12:00:00Z");
  it("labels the age as relative, never a bare time", () => {
    expect(askedLabel(at(0), "en", t, now)).toBe("helpAskedNow");
    expect(askedLabel(at(12), "en", t, now)).toBe("helpAskedMinutes:12");
    expect(askedLabel(at(180), "en", t, now)).toBe("helpAskedHours:3");
    expect(askedLabel(at(3000), "en", t, now)).toMatch(/^helpAskedOn:/);
  });
  it("grows with each icon and the measured label, and is the page edge when there is none", () => {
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
