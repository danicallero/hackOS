import { describe, expect, it } from "vitest";
import { EVENT_DATE_FIELDS, type EventDates, eventDateOrderIssues } from "./event-dates.js";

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
