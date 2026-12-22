import { describe, expect, it } from "vitest";
import {
  buildCertaintyWindows,
  buildPresenceBreakdown,
  buildPresenceIntervals,
  guaranteedPresenceMs,
  isPresentAt,
  type PresenceEvent,
  totalPresenceMs,
} from "../../src/modules/logistics/estimate.js";

/** H24. SUSPICIOUS_GAP default is 12h. */

const H = 3_600_000;
const base = Date.UTC(2026, 6, 4, 0, 0, 0);
const at = (hour: number) => base + hour * H;
const hours = (events: PresenceEvent[], cutoff: number) => totalPresenceMs(events, cutoff) / H;
const guaranteedHours = (events: PresenceEvent[], cutoff: number) =>
  guaranteedPresenceMs(events, cutoff) / H;

describe("presence estimation (H24)", () => {
  it("door in→out is a full continuous session even with no scans between", () => {
    const events: PresenceEvent[] = [
      { t: at(9), kind: "in" },
      { t: at(18), kind: "out" },
    ];
    expect(hours(events, at(24))).toBe(9);
    expect(isPresentAt(events, at(12))).toBe(true);
    expect(isPresentAt(events, at(19))).toBe(false);
    const [interval] = buildPresenceIntervals(events, at(24));
    expect(interval?.confirmed).toBe(true);
  });

  it("a quiet afternoon with no scans is not mistaken for having left", () => {
    const events: PresenceEvent[] = [
      { t: at(9), kind: "in" },
      { t: at(15), kind: "activity" },
    ];
    const intervals = buildPresenceIntervals(events, at(24));
    expect(intervals).toHaveLength(2);
    expect(isPresentAt(events, at(13))).toBe(true);
  });

  it("invalidates isolated activity windows once certainty expires", () => {
    const events: PresenceEvent[] = [
      { t: at(21), kind: "activity" },
      { t: at(35), kind: "activity" },
    ];
    const intervals = buildPresenceIntervals(events, at(48));
    // Neither isolated signal is confirmed inside its window.
    expect(intervals).toHaveLength(0);
    expect(isPresentAt(events, at(34))).toBe(false);
  });

  it("workshop before lunch extends the morning presence continuously", () => {
    const events: PresenceEvent[] = [
      { t: at(11), kind: "activity" },
      { t: at(14), kind: "activity" },
    ];
    const intervals = buildPresenceIntervals(events, at(24));
    expect(intervals).toHaveLength(2);
    const [morning] = intervals;
    expect(morning?.start).toBe(at(11));
    expect(morning?.confirmed).toBe(false);
    expect(isPresentAt(events, at(13))).toBe(true);
  });

  it("meal-only participant accrues chained windows without a global session cap", () => {
    const events: PresenceEvent[] = [
      { t: at(9), kind: "activity" },
      { t: at(14), kind: "activity" },
      { t: at(21), kind: "activity" },
    ];
    expect(hours(events, at(30))).toBe(21);
  });

  it("out authoritatively closes a presumed interval at the out time", () => {
    const events: PresenceEvent[] = [
      { t: at(9), kind: "activity" },
      { t: at(10), kind: "out" },
    ];
    expect(hours(events, at(24))).toBe(1);
    expect(isPresentAt(events, at(11))).toBe(false);
    const [interval] = buildPresenceIntervals(events, at(24));
    expect(interval?.confirmed).toBe(true);
  });

  it("does not let a late exit revive an already invalidated session", () => {
    const events: PresenceEvent[] = [
      { t: at(0), kind: "in" },
      { t: at(48), kind: "out" },
    ];
    expect(hours(events, at(72))).toBe(0);
  });

  it("currently open door-in counts as present up to now, capped by window", () => {
    const events: PresenceEvent[] = [{ t: at(9), kind: "in" }];
    expect(isPresentAt(events, at(10))).toBe(true);
    expect(isPresentAt(events, at(22))).toBe(false);
    const intervals = buildPresenceIntervals(events, at(10));
    expect(intervals[0]?.confirmed).toBe(false);
  });
});

describe("rolling certainty windows", () => {
  it("carries only secured time into the anonymous audit record", () => {
    expect(
      guaranteedHours(
        [
          { t: at(9), kind: "in" },
          { t: at(18), kind: "out" },
        ],
        at(24),
      ),
    ).toBe(9);
    expect(guaranteedHours([{ t: at(9), kind: "in" }], at(24))).toBe(0);
  });

  it("does not credit malformed duplicate entries, but keeps the valid later session", () => {
    expect(
      guaranteedHours(
        [
          { t: at(9), kind: "in" },
          { t: at(10), kind: "in" },
          { t: at(12), kind: "out" },
        ],
        at(24),
      ),
    ).toBe(2);
  });

  it("deduplicates repeated exits and does not extend time past the first exit", () => {
    expect(
      guaranteedHours(
        [
          { t: at(9), kind: "in" },
          { t: at(12), kind: "out" },
          { t: at(12), kind: "out" },
        ],
        at(24),
      ),
    ).toBe(3);
  });

  it("secures entry-to-activity and opens a fresh window at the activity", () => {
    const windows = buildCertaintyWindows(
      [
        { t: at(0), kind: "in" },
        { t: at(5), kind: "activity" },
      ],
      at(6),
    );
    expect(windows).toEqual([
      {
        start: at(0),
        deadline: at(12),
        securedUntil: at(5),
        status: "secured",
        openedBy: "in",
        openedByActivity: null,
        closedBy: "activity",
        closedByActivity: null,
        conflict: false,
      },
      {
        start: at(5),
        deadline: at(17),
        securedUntil: null,
        status: "provisional",
        openedBy: "activity",
        openedByActivity: null,
        closedBy: null,
        closedByActivity: null,
        conflict: false,
      },
    ]);
  });

  it("chains activities and secures each elapsed segment", () => {
    const windows = buildCertaintyWindows(
      [
        { t: at(0), kind: "in" },
        { t: at(5), kind: "activity" },
        { t: at(15), kind: "activity" },
        { t: at(18), kind: "out" },
      ],
      at(20),
    );
    expect(windows.map((window) => [window.start, window.securedUntil, window.closedBy])).toEqual([
      [at(0), at(5), "activity"],
      [at(5), at(15), "activity"],
      [at(15), at(18), "out"],
    ]);
  });

  it("shows an expired unconfirmed window as invalid", () => {
    const [window] = buildCertaintyWindows([{ t: at(0), kind: "in" }], at(13));
    expect(window?.status).toBe("invalid");
    expect(window?.securedUntil).toBeNull();
  });

  it("illegal in→in never secures: the first window is a zero-credit conflict", () => {
    // Only reachable via manual log edits.
    const events: PresenceEvent[] = [
      { t: at(0), kind: "in" },
      { t: at(2), kind: "in" },
      { t: at(4), kind: "out" },
    ];
    const windows = buildCertaintyWindows(events, at(6));
    expect(windows[0]).toMatchObject({
      start: at(0),
      status: "invalid",
      conflict: true,
      securedUntil: null,
    });
    expect(windows[1]).toMatchObject({ start: at(2), status: "secured", conflict: false });
    expect(hours(events, at(6))).toBe(2);
  });

  it("flags in→in as a conflict even when the first window already expired", () => {
    const windows = buildCertaintyWindows(
      [
        { t: at(0), kind: "in" },
        { t: at(14), kind: "in" },
      ],
      at(15),
    );
    expect(windows[0]).toMatchObject({ status: "invalid", conflict: true });
    expect(windows[1]).toMatchObject({ status: "provisional", conflict: false });
  });

  it("an activity between two entries legitimizes the sequence (no conflict)", () => {
    const events: PresenceEvent[] = [
      { t: at(0), kind: "in" },
      { t: at(3), kind: "activity" },
      { t: at(5), kind: "in" },
    ];
    const windows = buildCertaintyWindows(events, at(6));
    expect(windows.every((window) => !window.conflict)).toBe(true);
    expect(windows[0]?.status).toBe("secured");
    expect(windows[1]?.status).toBe("secured");
  });
});

describe("presence breakdown (H24 CSV export)", () => {
  it("attributes a window to the activity that closed it", () => {
    const events: PresenceEvent[] = [
      { t: at(9), kind: "in" },
      { t: at(14), kind: "activity", activityName: "Lunch" },
    ];
    const [door] = buildPresenceBreakdown(events, at(24));
    expect(door).toMatchObject({
      start: at(9),
      end: at(14),
      confirmed: false,
      expired: false,
      activityName: "Lunch",
    });
  });

  it("attributes a window to the activity that opened it, when nothing closes it yet", () => {
    const events: PresenceEvent[] = [{ t: at(9), kind: "activity", activityName: "Breakfast" }];
    const [window] = buildPresenceBreakdown(events, at(10));
    expect(window).toMatchObject({ activityName: "Breakfast", expired: false });
  });

  it("includes an unconfirmed expired window with zero-hour attribution", () => {
    const events: PresenceEvent[] = [{ t: at(0), kind: "in" }];
    const [window] = buildPresenceBreakdown(events, at(13));
    expect(window).toMatchObject({ start: at(0), confirmed: false, expired: true });
    // Expired time must count as zero.
    expect(buildPresenceIntervals(events, at(13))).toHaveLength(0);
  });
});

describe("help checkpoints (H66, H24)", () => {
  it("secures a provisional window opened by a door entry", () => {
    const events: PresenceEvent[] = [
      { t: at(9), kind: "in" },
      { t: at(14), kind: "help" },
    ];
    const [first, renewed] = buildCertaintyWindows(events, at(15));
    expect(first).toMatchObject({ status: "secured", securedUntil: at(14), closedBy: "help" });
    expect(renewed).toMatchObject({ openedBy: "help", status: "provisional" });
    expect(guaranteedHours(events, at(15))).toBe(5);
  });

  it("never creates presence on its own", () => {
    const events: PresenceEvent[] = [{ t: at(10), kind: "help" }];
    expect(buildCertaintyWindows(events, at(11))).toHaveLength(0);
    expect(hours(events, at(11))).toBe(0);
    expect(isPresentAt(events, at(10))).toBe(false);
  });

  it("is ignored once the window expired and does not revive it", () => {
    const events: PresenceEvent[] = [
      { t: at(0), kind: "in" },
      { t: at(13), kind: "help" },
    ];
    expect(hours(events, at(14))).toBe(0);
    expect(buildPresenceIntervals(events, at(14))).toHaveLength(0);
  });

  it("does not hide an illegal in→in or change door state", () => {
    const events: PresenceEvent[] = [
      { t: at(9), kind: "in" },
      { t: at(10), kind: "help" },
      { t: at(11), kind: "in" },
    ];
    expect(buildCertaintyWindows(events, at(12)).some((w) => w.conflict)).toBe(true);
    expect(guaranteedHours(events, at(12))).toBe(1);
  });
});

describe("certainty windows over a mixed day (H24)", () => {
  it("pins every window field across entry, activity, help, conflict, lapse and exit", () => {
    const events: PresenceEvent[] = [
      { t: at(0), kind: "in" },
      { t: at(1), kind: "activity", activityName: "Workshop" },
      { t: at(2), kind: "help" },
      { t: at(3), kind: "in" },
      { t: at(4), kind: "in" },
      { t: at(5), kind: "out" },
      { t: at(30), kind: "in" },
    ];
    const windows = buildCertaintyWindows(events, at(60));
    expect(
      windows.map((w) => [
        w.openedBy,
        w.openedByActivity,
        w.closedBy,
        w.closedByActivity,
        w.status,
        w.conflict,
        w.securedUntil === null ? null : (w.securedUntil - base) / H,
      ]),
    ).toEqual([
      ["in", null, "activity", "Workshop", "secured", false, 1],
      ["activity", "Workshop", "help", null, "secured", false, 2],
      ["help", null, "in", null, "secured", false, 3],
      ["in", null, null, null, "invalid", true, null],
      ["in", null, "out", null, "secured", false, 5],
      ["in", null, null, null, "invalid", false, null],
    ]);
  });
});
