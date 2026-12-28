import { opensWithQueue } from "./project-tab";

describe("what the Project tab opens with (H38)", () => {
  const now = Date.parse("2027-02-28T10:00:00Z");
  const later = "2027-02-28T14:00:00Z";
  const earlier = "2027-02-28T09:00:00Z";
  const opens = (
    entries: { status: string; hidden?: { startsAt: string | null } | null }[],
    endsAt: string | null = later,
  ) => opensWithQueue(entries, endsAt, now);

  it("is My queue while a team has a turn left in the judging", () => {
    expect(opens([{ status: "waiting", hidden: null }])).toBe(true);
    expect(opens([{ status: "completed" }, { status: "waiting" }])).toBe(true);
    expect(opens([{ status: "waiting" }], null)).toBe(true);
  });

  it("is My projects before the judging starts and once it ends", () => {
    expect(opens([{ status: "waiting", hidden: { startsAt: later } }])).toBe(false);
    expect(opens([{ status: "waiting" }], earlier)).toBe(false);
  });

  it("stays on My queue past the end for a team already at a room", () => {
    for (const status of ["called", "in_room", "presenting"])
      expect(opens([{ status }], earlier)).toBe(true);
  });

  it("is My projects for a person with no queue left", () => {
    expect(opens([])).toBe(false);
    expect(opens([{ status: "completed" }, { status: "no_show" }])).toBe(false);
  });
});
