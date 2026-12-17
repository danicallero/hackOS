import { describe, expect, it } from "vitest";
import { attendanceByRole, percent } from "./attendance";

describe("H27 attendance figures", () => {
  it("adds up the two halves of a role and orders by expected people", () => {
    expect(
      attendanceByRole([
        { role: "Mentor", eligible: 2, accredited: 1, inside: 1 },
        { role: "Hacker", eligible: 90, accredited: 80, inside: 60 },
        { role: "Mentor", eligible: 3, accredited: 3, inside: 2 },
      ]),
    ).toEqual([
      { role: "Hacker", eligible: 90, accredited: 80, inside: 60 },
      { role: "Mentor", eligible: 5, accredited: 4, inside: 3 },
    ]);
  });

  it("gives no percentage of nobody", () => {
    expect(percent(0, 0)).toBeNull();
    expect(percent(2, 3)).toBe(67);
  });
});
