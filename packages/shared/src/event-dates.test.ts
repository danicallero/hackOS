import { describe, expect, it } from "vitest";
import {
  EVENT_DATE_FIELDS,
  type EventDates,
  eventDateOrderIssues,
  projectCreationHold,
  resolveHelperWindow,
} from "./event-dates.js";

const unset = Object.fromEntries(EVENT_DATE_FIELDS.map((field) => [field, null])) as EventDates;
const issues = (dates: Partial<EventDates>) => eventDateOrderIssues({ ...unset, ...dates });

describe("event date order (H17, H39, H47, H52)", () => {
  it("accepts unset dates and a calendar in order", () => {
    expect(issues({})).toEqual([]);
    expect(issues({ eventStartsAt: 5 })).toEqual([]);
    expect(
      issues({
        eventReminderScheduledAt: 1,
        eventStartsAt: 2,
        hackingStartsAt: 3,
        hackingEndsAt: 4,
      }),
    ).toEqual([]);
  });

  it("names the pair whose end is not after its start", () => {
    expect(issues({ judgingStartsAt: 5, judgingEndsAt: 5 })).toEqual([
      { earlier: "judgingStartsAt", later: "judgingEndsAt" },
    ]);
    expect(issues({ eventReminderScheduledAt: 6, eventStartsAt: 5 })).toEqual([
      { earlier: "eventReminderScheduledAt", later: "eventStartsAt" },
    ]);
  });

  it("resolves project dates that follow hacking, without reporting hacking twice", () => {
    expect(issues({ hackingStartsAt: 9, hackingEndsAt: 3 })).toEqual([
      { earlier: "hackingStartsAt", later: "hackingEndsAt" },
    ]);
    expect(issues({ hackingStartsAt: 4, hackingEndsAt: 9, projectSubmissionsCloseAt: 2 })).toEqual([
      { earlier: "projectDraftsOpenAt", later: "projectSubmissionsCloseAt" },
    ]);
  });
});

describe("when the support team can be there (H62)", () => {
  const none = {
    helpersStartAt: null,
    helpersEndAt: null,
    hackingStartsAt: null,
    hackingEndsAt: null,
    eventStartsAt: 1,
    eventEndsAt: 9,
  };
  const hacking = { ...none, hackingStartsAt: 3, hackingEndsAt: 7 };

  it("follows the hacking, else the event, each end on its own", () => {
    expect(resolveHelperWindow(none)).toEqual({ startsAt: 1, endsAt: 9 });
    expect(resolveHelperWindow(hacking)).toEqual({ startsAt: 3, endsAt: 7 });
    expect(resolveHelperWindow({ ...hacking, helpersEndAt: 8 })).toEqual({
      startsAt: 3,
      endsAt: 8,
    });
  });

  it("names the pair when an own date passes the one that follows", () => {
    expect(issues({ ...hacking, helpersStartAt: 7 })).toEqual([
      { earlier: "helpersStartAt", later: "helpersEndAt" },
    ]);
    expect(issues({ ...hacking, helpersStartAt: 2, helpersEndAt: 12 })).toEqual([]);
  });
});

describe("why a project cannot be created (H19)", () => {
  const start = "2027-02-26T20:00:00.000Z";
  const end = "2027-02-28T08:00:00.000Z";
  const hacking = { hackingStartsAt: start, hackingEndsAt: end };
  const at = (iso: string) => Date.parse(iso);

  it("names the opening before the window and the deadline after it", () => {
    expect(projectCreationHold(hacking, at("2027-02-20T00:00:00Z"))).toEqual({
      reason: "notOpen",
      opensAt: start,
    });
    expect(projectCreationHold(hacking, at("2027-03-01T00:00:00Z"))).toEqual({ reason: "closed" });
  });

  it("prefers the project dates over the hacking window", () => {
    const opensAt = "2027-02-25T10:00:00.000Z";
    expect(
      projectCreationHold({ ...hacking, projectDraftsOpenAt: opensAt }, at("2027-02-20T00:00:00Z")),
    ).toEqual({ reason: "notOpen", opensAt });
    expect(
      projectCreationHold(
        { ...hacking, projectSubmissionsCloseAt: "2027-02-27T00:00:00.000Z" },
        at("2027-02-27T12:00:00Z"),
      ),
    ).toEqual({ reason: "closed" });
  });

  it("claims no date as the reason inside the window, without dates or without an answer", () => {
    const unavailable = { reason: "unavailable" };
    expect(projectCreationHold(hacking, at("2027-02-27T00:00:00Z"))).toEqual(unavailable);
    expect(projectCreationHold({ hackingStartsAt: start }, 0)).toEqual(unavailable);
    expect(projectCreationHold(null)).toEqual(unavailable);
  });
});
