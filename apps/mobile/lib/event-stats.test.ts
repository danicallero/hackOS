import { CAPABILITIES } from "@hackos/shared/capabilities";
import { attendanceByRole, continuousHours, percent, topBy } from "./event-stats";
import { canViewEventStatistics, canViewStaffStatistics } from "./tabs";

jest.mock("./api", () => ({ apiFetch: jest.fn() }));

describe("event statistics (H27)", () => {
  it("is shown only to holders of the logistics statistics capability", () => {
    expect(canViewEventStatistics([CAPABILITIES.LOGISTICS_STATS])).toBe(true);
    expect(canViewEventStatistics([CAPABILITIES.ADMIN_ALL])).toBe(true);
    expect(canViewEventStatistics([CAPABILITIES.ACCREDIT_SCAN])).toBe(false);
    expect(canViewStaffStatistics([CAPABILITIES.ACCREDIT_SCAN])).toBe(true);
  });

  it("merges a role's operator split into one row, largest first, without empty roles", () => {
    expect(
      attendanceByRole([
        { role: "Mentor", eligible: 4, accredited: 3, inside: 1 },
        { role: "Participant", eligible: 90, accredited: 70, inside: 40 },
        { role: "Participant", eligible: 10, accredited: 8, inside: 5 },
        { role: "Unassigned", eligible: 0, accredited: 0, inside: 0 },
      ]),
    ).toEqual([
      { role: "Participant", eligible: 100, accredited: 78, inside: 45 },
      { role: "Mentor", eligible: 4, accredited: 3, inside: 1 },
    ]);
  });

  it("zero-fills the quiet hours between the first and last arrival", () => {
    expect(
      continuousHours([
        { bucket: "2026-02-20T09:00:00.000Z", n: 5 },
        { bucket: "2026-02-20T12:00:00.000Z", n: 2 },
      ]).map((row) => row.n),
    ).toEqual([5, 0, 0, 2]);
    expect(continuousHours([])).toEqual([]);
  });

  it("keeps the most attended rows and rounds shares", () => {
    const rows = [{ n: 1 }, { n: 0 }, { n: 9 }, { n: 4 }];
    expect(topBy(rows, (row) => row.n, 2)).toEqual([{ n: 9 }, { n: 4 }]);
    expect(percent(1, 3)).toBe(33);
    expect(percent(1, 0)).toBeNull();
  });
});
