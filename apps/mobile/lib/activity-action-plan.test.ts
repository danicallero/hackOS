import { planActivityActions } from "./activity-action-plan";

const base = {
  startsAt: "2027-02-12T10:00:00.000Z",
  endsAt: "2027-02-12T11:00:00.000Z",
  reminderOn: false,
  canScan: false,
  canEdit: false,
  hasStaffSheet: false,
};
const at = (time: string) => Date.parse(`2027-02-12T${time}:00.000Z`);
const keys = (plan: ReturnType<typeof planActivityActions>) => plan.map((entry) => entry.key);

describe("activity actions by person and moment (H45)", () => {
  it("keeps an attendee's reminder and calendar before and after it starts", () => {
    expect(planActivityActions({ ...base, now: at("09:00") })).toEqual([
      { key: "reminder", primary: true },
      { key: "calendar", primary: false },
    ]);
    expect(planActivityActions({ ...base, now: at("14:00") })).toEqual([
      { key: "reminder", primary: false },
      { key: "calendar", primary: false },
    ]);
  });

  it("adds a sponsor's contact", () => {
    const sponsor = { ...base, hasStaffSheet: true };
    expect(keys(planActivityActions({ ...sponsor, now: at("12:00") }))).toContain("staff");
  });

  it("gives an organizer edit as the main action, even for a past activity", () => {
    const organizer = { ...base, canEdit: true, hasStaffSheet: true };
    expect(planActivityActions({ ...organizer, now: at("14:00") })).toEqual([
      { key: "edit", primary: true },
      { key: "reminder", primary: false },
      { key: "staff", primary: false },
    ]);
  });

  it("puts the scanner first around the activity and keeps it afterwards", () => {
    const scanner = { ...base, canScan: true, canEdit: true, hasStaffSheet: true };
    expect(planActivityActions({ ...scanner, now: at("09:45") })[0]).toEqual({
      key: "scanner",
      primary: true,
    });
    expect(planActivityActions({ ...scanner, now: at("14:00") })[0]?.key).toBe("edit");
    expect(keys(planActivityActions({ ...scanner, now: at("14:00") }))).toContain("scanner");
  });
});
