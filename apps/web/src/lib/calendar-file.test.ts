import { describe, expect, it } from "vitest";
import { calendarFile } from "./calendar-file";

describe("calendarFile (H45)", () => {
  it("writes the description without Markdown markers", () => {
    const file = calendarFile({
      id: 1,
      title: "Dinner",
      startsAt: "2027-02-26T20:00:00.000Z",
      endsAt: "2027-02-26T21:00:00.000Z",
      description: "# Time to refuel\n\n- Have your **badge** ready",
    });
    expect(file).toContain("DESCRIPTION:Time to refuel\\n\\n- Have your badge ready\r\n");
  });
});
