import { describe, expect, it } from "vitest";
import { companyActivities } from "./rsvp-tab";

const item = (activityId: number, answer: "yes" | "no" | "unsure" | null, startsAt: string) => ({
  activityId,
  name: `a${activityId}`,
  description: null,
  date: startsAt,
  closesAt: startsAt,
  location: null,
  answer,
  locked: false,
  isMeal: true,
  startsAt,
});

describe("company RSVP headcount (H43)", () => {
  it("keeps unsure apart from unanswered, ordered by start", () => {
    const rows = companyActivities([
      {
        userId: 1,
        name: "A",
        surname: null,
        dietary: null,
        items: [item(2, "yes", "2027-01-02"), item(1, "unsure", "2027-01-01")],
      },
      { userId: 2, name: "B", surname: null, dietary: null, items: [item(2, null, "2027-01-02")] },
    ]);
    expect(rows.map((r) => [r.item.activityId, r.yes, r.no, r.unsure, r.open])).toEqual([
      [1, 0, 0, 1, 0],
      [2, 1, 0, 0, 1],
    ]);
  });
});
