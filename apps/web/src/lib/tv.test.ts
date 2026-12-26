import { describe, expect, it } from "vitest";
import type { PublicEvent } from "@/lib/types";
import {
  agendaAt,
  bestSponsorColumns,
  DEFAULT_LIVE_CONFIG,
  liveConfigFrom,
  resolveTimer,
  SCHEDULE_ROW_MAX_EM,
  SCHEDULE_ROW_MIN_EM,
  scheduleRows,
  TV_CONTROL_MODES,
  upcomingWindow,
  wifiJoinCode,
} from "./tv";

// H41/H42

describe("TV control modes", () => {
  it("contains exactly the current runtime modes", () => {
    expect(TV_CONTROL_MODES).toEqual([
      "live",
      "rooms",
      "schedule",
      "sponsors",
      "wifi",
      "github",
      "connections",
    ]);
  });
});

describe("liveConfigFrom", () => {
  it("falls back to defaults for a missing or malformed payload", () => {
    expect(liveConfigFrom(null)).toEqual(DEFAULT_LIVE_CONFIG);
    expect(liveConfigFrom("nonsense")).toEqual(DEFAULT_LIVE_CONFIG);
    expect(liveConfigFrom({ sponsors: { show: false } })).toEqual({
      ...DEFAULT_LIVE_CONFIG,
      sponsors: { show: false },
    });
  });

  it("keeps recognized values and drops unusable ones", () => {
    const config = liveConfigFrom({
      timer: { show: true, target: "hackingEndsAt", label: "  ", endsAt: "2026-03-01T10:00:00Z" },
      schedule: { show: true, upcoming: 3 },
      wifi: { show: true, showPassword: false },
    });
    expect(config.timer.target).toBe("hackingEndsAt");
    expect(config.timer.label).toBeNull();
    expect(config.schedule.upcoming).toBe(3);
    expect(config.wifi.showPassword).toBe(false);

    expect(liveConfigFrom({ timer: { target: "whenever" } }).timer.target).toBe("auto");
    expect(liveConfigFrom({ schedule: { upcoming: 0 } }).schedule.upcoming).toBe(
      DEFAULT_LIVE_CONFIG.schedule.upcoming,
    );
    expect(liveConfigFrom({ schedule: { upcoming: 500 } }).schedule.upcoming).toBe(20);
  });
});

describe("resolveTimer", () => {
  const event = {
    hackingStartsAt: "2026-03-01T09:00:00Z",
    hackingEndsAt: "2026-03-02T09:00:00Z",
    judgingStartsAt: null,
    judgingEndsAt: null,
  } as PublicEvent;

  it("defers to the phase logic on auto", () => {
    expect(resolveTimer(DEFAULT_LIVE_CONFIG, event)).toEqual({ kind: "phase" });
  });

  it("counts to a configured event date", () => {
    const config = liveConfigFrom({ timer: { target: "hackingEndsAt", label: "Fin del hacking" } });
    expect(resolveTimer(config, event)).toEqual({
      kind: "fixed",
      endsAt: "2026-03-02T09:00:00Z",
      label: "Fin del hacking",
    });
  });

  it("counts to a custom datetime", () => {
    const config = liveConfigFrom({
      timer: { target: "custom", endsAt: "2026-03-01T18:00:00Z", label: "Entrega" },
    });
    expect(resolveTimer(config, event)).toMatchObject({
      kind: "fixed",
      endsAt: "2026-03-01T18:00:00Z",
    });
  });

  it("falls back to the phase logic when the chosen date is not set", () => {
    // Judging window never filled in, or a custom timer with no datetime:
    // better the live phase than a frozen "--:--:--" on the wall.
    expect(resolveTimer(liveConfigFrom({ timer: { target: "judgingEndsAt" } }), event)).toEqual({
      kind: "phase",
    });
    expect(resolveTimer(liveConfigFrom({ timer: { target: "custom" } }), event)).toEqual({
      kind: "phase",
    });
    expect(resolveTimer(liveConfigFrom({ timer: { target: "hackingEndsAt" } }), null)).toEqual({
      kind: "phase",
    });
  });
});

describe("upcomingWindow", () => {
  const activity = (id: number, startHour: number, endHour: number) => ({
    id,
    startsAt: `2026-03-01T${String(startHour).padStart(2, "0")}:00:00Z`,
    endsAt: `2026-03-01T${String(endHour).padStart(2, "0")}:00:00Z`,
  });
  const day = [activity(1, 9, 10), activity(2, 11, 12), activity(3, 13, 14), activity(4, 15, 16)];
  const at = (hour: number) =>
    new Date(`2026-03-01T${String(hour).padStart(2, "0")}:30:00Z`).getTime();

  it("parks on the first activity that hasn't finished", () => {
    // 11:30 — activity 2 is running, so it stays in view rather than scrolling off.
    const window = upcomingWindow(day, at(11), 2);
    expect(window.startIndex).toBe(1);
    expect(window.firstUpcomingIndex).toBe(1);
  });

  it("sits at the start of the day before anything has happened", () => {
    expect(upcomingWindow(day, at(7), 2).startIndex).toBe(0);
  });

  it("keeps the block full at the end of the day instead of showing blank rows", () => {
    // 15:30 — only activity 4 is left, but two rows still fit, so the block
    // scrolls no further than the last full page.
    const window = upcomingWindow(day, at(15), 2);
    expect(window.startIndex).toBe(2);
    expect(window.firstUpcomingIndex).toBe(3);
  });

  it("holds on the tail once everything is over", () => {
    const window = upcomingWindow(day, at(23), 2);
    expect(window.startIndex).toBe(2);
    expect(window.firstUpcomingIndex).toBe(-1);
  });

  it("sorts unordered input and copes with an empty agenda", () => {
    const shuffled = [day[2], day[0], day[3], day[1]];
    expect(upcomingWindow(shuffled, at(7), 3).ordered.map((i) => i.id)).toEqual([1, 2, 3, 4]);
    expect(upcomingWindow([], at(9), 3)).toEqual({
      ordered: [],
      startIndex: 0,
      firstUpcomingIndex: -1,
    });
  });
});

describe("bestSponsorColumns", () => {
  const grid = (over: Partial<Parameters<typeof bestSponsorColumns>[0]> = {}) =>
    bestSponsorColumns({ count: 6, width: 1200, height: 700, gap: 12, maxColumns: 6, ...over });

  it("takes the fewest columns whose rows still fit — the biggest logos", () => {
    // Two columns would need three rows of tall tiles and overflow.
    expect(grid({ width: 1200, height: 700 })).toBe(3);
    expect(grid({ width: 1200, height: 1400 })).toBe(2);
  });

  it("never drops to a single column, even for one sponsor", () => {
    expect(grid({ count: 1 })).toBe(2);
    expect(grid({ count: 2, width: 400, height: 2000 })).toBe(2);
  });

  it("never uses more columns than there are sponsors", () => {
    expect(grid({ count: 3, width: 2000, height: 100 })).toBe(3);
  });

  it("falls back to the cap when nothing fits, and copes with no measurement yet", () => {
    // Nothing fits: the most columns overflow least.
    expect(grid({ count: 12, width: 600, height: 50, maxColumns: 4 })).toBe(4);
    // Before the ResizeObserver has reported.
    expect(grid({ width: 0, height: 0 })).toBe(2);
    expect(grid({ count: 0, width: 0, height: 0 })).toBe(2);
  });
});

describe("wifiJoinCode", () => {
  it("builds a payload a phone camera joins from", () => {
    expect(wifiJoinCode({ ssid: "hackos-guest", password: "h4ck-th3-pl4n3t" })).toBe(
      "WIFI:T:WPA;S:hackos-guest;P:h4ck-th3-pl4n3t;;",
    );
  });

  it("marks a network with no password as open", () => {
    expect(wifiJoinCode({ ssid: "hackos-open", password: null })).toBe(
      "WIFI:T:nopass;S:hackos-open;;",
    );
  });

  it("escapes the characters that would otherwise end a field early", () => {
    // Unescaped, the scan would silently join with the wrong credentials.
    expect(wifiJoinCode({ ssid: "a;b", password: 'p:a,s"s\\word' })).toBe(
      'WIFI:T:WPA;S:a\\;b;P:p\\:a\\,s\\"s\\\\word;;',
    );
  });
});

describe("scheduleRows", () => {
  it("honours the rows asked for while they fit", () => {
    expect(scheduleRows(26, 6, false).rows).toBe(6);
    expect(scheduleRows(26, 2, false)).toEqual({ rows: 2, rowEm: SCHEDULE_ROW_MAX_EM });
  });

  it("never shows a cut or crowded row", () => {
    for (let height = 4; height < 110; height += 0.7)
      for (const fill of [true, false]) {
        const { rows, rowEm } = scheduleRows(height, 8, fill);
        expect(rows * rowEm).toBeLessThanOrEqual(height + 1e-9);
        expect(rowEm).toBeGreaterThanOrEqual(SCHEDULE_ROW_MIN_EM);
      }
  });

  it("fills a tall screen when asked to", () => {
    const { rows, rowEm } = scheduleRows(100, 6, true);
    expect(rows * rowEm).toBeCloseTo(100);
  });
});

describe("agendaAt", () => {
  const at = (hour: number) => new Date(Date.UTC(2027, 1, 26, hour)).toISOString();
  const item = (title: string, from: number, to: number) => ({
    id: from,
    title,
    startsAt: at(from),
    endsAt: at(to),
  });
  const ids = (list: { title: string }[]) => list.map(({ title }) => title);
  const now = Date.parse(at(12));

  it("puts what is running first, latest start leading, and drops what is over", () => {
    const agenda = agendaAt(
      [item("dinner", 20, 21), item("all-day", 1, 23), item("past", 8, 9), item("talk", 11, 13)],
      now,
    );
    expect(agenda.running).toBe(true);
    expect(ids(agenda.focus)).toEqual(["talk", "all-day"]);
    expect(ids(agenda.later)).toEqual(["dinner"]);
  });

  it("falls back to everything that starts next at the same time", () => {
    const agenda = agendaAt([item("c", 16, 17), item("a", 14, 15), item("b", 14, 16)], now);
    expect(agenda.running).toBe(false);
    expect(ids(agenda.focus)).toEqual(["a", "b"]);
    expect(ids(agenda.later)).toEqual(["c"]);
  });

  it("never loses an activity when many run at once", () => {
    const agenda = agendaAt(
      ["a", "b", "c", "d"].map((title, index) => item(title, 8 + index, 20)),
      now,
    );
    expect(ids(agenda.focus)).toEqual(["d", "c", "b"]);
    expect(ids(agenda.later)).toEqual(["a"]);
  });

  it("is empty once the programme is over", () => {
    expect(agendaAt([item("past", 8, 9)], now)).toEqual({ focus: [], running: false, later: [] });
  });
});
