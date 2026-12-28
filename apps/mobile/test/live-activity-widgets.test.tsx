/**
 * #966 (H38, H25/H26): the iOS Live Activity layouts receive APNs props
 * directly, so they must build every presentation for edge-case and
 * future-version payloads without throwing.
 */

import * as SwiftUI from "@expo/ui/swift-ui";
import * as SwiftUIModifiers from "@expo/ui/swift-ui/modifiers";
import { ACTIVITY_KINDS, activityKind } from "@hackos/shared/activity-kinds";
import {
  type AccreditationLiveProps,
  type ActivityLiveProps,
  type AttendeeActivityLiveProps,
  accreditationLiveLabels,
  activityLiveLabels,
  attendeeActivityLiveLabels,
  type DeadlineLiveProps,
  deadlineLiveLabels,
  type QueueLiveProps,
  queueLiveLabels,
  queueWaitText,
} from "@hackos/shared/live-activities";
import type { LiveActivityEnvironment } from "expo-widgets";
import * as AccreditationWidget from "@/widgets/accreditation-activity";
import * as AttendeeWidget from "@/widgets/attendee-activity";
import * as DeadlineWidget from "@/widgets/deadline-activity";
import * as QueueWidget from "@/widgets/queue-activity";
import * as StaffWidget from "@/widgets/staff-activity";
import { queueProps as queue } from "./live-activity-samples";

type Layout<P> = (props: P, environment: LiveActivityEnvironment) => Record<string, unknown>;

/**
 * The `'widget'` Babel transform turns each layout into source text that the
 * widget extension evaluates on its own. Evaluate it the same way: with only
 * the JSX runtime and `@expo/ui/swift-ui` names in scope, so any reference to
 * module-scope code fails here exactly as it would on the device.
 */
function evaluateLayout<P>(source: unknown): Layout<P> {
  expect(typeof source).toBe("string");
  const allowed = new Set([...Object.keys(SwiftUI), ...Object.keys(SwiftUIModifiers)]);
  const scope = new Proxy(
    {},
    {
      has: (_target, key) => typeof key === "string" && !(key in globalThis),
      get: (_target, key) => {
        if (key === Symbol.unscopables) return undefined;
        const name = String(key);
        if (/^_jsxs?$/.test(name)) {
          return (type: unknown, props: Record<string, unknown>) => ({ type, props });
        }
        if (name === "_Fragment") return "Fragment";
        if (allowed.has(name)) {
          return name[0] === name[0]!.toUpperCase()
            ? name
            : (...args: unknown[]) => ({ modifier: name, args });
        }
        throw new ReferenceError(`${name} is not available to a 'widget' layout`);
      },
    },
  );
  const factory = new Function("scope", `with (scope) { return (${source as string}); }`);
  return factory(scope) as Layout<P>;
}

const QueueActivityLayout = evaluateLayout<QueueLiveProps>(QueueWidget.QueueActivityLayout);
const StaffActivityLayout = evaluateLayout<ActivityLiveProps>(StaffWidget.StaffActivityLayout);
const AttendeeActivityLayout = evaluateLayout<AttendeeActivityLiveProps>(
  AttendeeWidget.AttendeeActivityLayout,
);
const DeadlineActivityLayout = evaluateLayout<DeadlineLiveProps>(
  DeadlineWidget.DeadlineActivityLayout,
);
const AccreditationActivityLayout = evaluateLayout<AccreditationLiveProps>(
  AccreditationWidget.AccreditationActivityLayout,
);

const environment = {
  colorScheme: "dark",
  isLuminanceReduced: false,
} as unknown as LiveActivityEnvironment;

const SLOTS = [
  "banner",
  "bannerSmall",
  "compactLeading",
  "compactTrailing",
  "minimal",
  "expandedLeading",
  "expandedTrailing",
  "expandedBottom",
];

const TIME_ZONE = "Europe/Madrid";
const LUNCH = { startsAt: "2026-02-20T12:00:00.000Z", endsAt: "2026-02-20T13:30:00.000Z" };

function activity(overrides: Partial<ActivityLiveProps> = {}): ActivityLiveProps {
  return {
    v: 1,
    kind: "activity",
    phase: "upcoming",
    activityId: 12,
    name: "Lunch",
    category: "meal",
    location: null,
    ...LUNCH,
    scanned: 0,
    scanUrl: "hackos://scan?activity=12",
    url: "hackos://scan?activity=12",
    labels: activityLiveLabels(
      "en",
      { startsAt: LUNCH.startsAt, accredited: overrides.accredited ?? null },
      TIME_ZONE,
    ),
    updatedAt: "2026-02-20T11:40:00.000Z",
    ...overrides,
  };
}

function texts(node: unknown): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  // The thin space before a unit is the shared `duration.test.ts`'s.
  if (typeof node === "string" || typeof node === "number")
    return [String(node).replaceAll("\u2006", " ")];
  if (Array.isArray(node)) return node.flatMap(texts);
  const props = (node as { props?: { children?: unknown } }).props;
  return props ? texts(props.children) : [];
}

type Node = { type?: unknown; props?: Record<string, unknown> };

function nodes(node: unknown, type: string): Node[] {
  if (node === null || node === undefined || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap((child) => nodes(child, type));
  const current = node as Node;
  const own = current.type === type ? [current] : [];
  return [...own, ...nodes(current.props?.children, type)];
}

function timerBounds(node: Node | undefined): { lower: string; upper: string } {
  const interval = node?.props?.timerInterval as { lower: Date; upper: Date } | undefined;
  if (!interval) throw new Error("node has no timerInterval");
  return { lower: interval.lower.toISOString(), upper: interval.upper.toISOString() };
}

const NOW = Date.parse("2026-02-20T12:00:00.000Z");

function attendee(overrides: Partial<AttendeeActivityLiveProps> = {}): AttendeeActivityLiveProps {
  return {
    v: 1,
    kind: "attendee_activity",
    phase: "upcoming",
    scheduleId: 21,
    name: "Rust workshop",
    category: "workshop",
    location: "A2.1",
    startsAt: "2026-02-20T12:10:00.000Z",
    endsAt: "2026-02-20T13:10:00.000Z",
    url: "hackos://schedule/21",
    labels: attendeeActivityLiveLabels("en", "2026-02-20T12:10:00.000Z", TIME_ZONE),
    updatedAt: "2026-02-20T12:00:00.000Z",
    ...overrides,
  };
}

function deadline(overrides: Partial<DeadlineLiveProps> = {}): DeadlineLiveProps {
  return {
    v: 1,
    kind: "deadline",
    phase: "open",
    startsAt: "2026-02-19T00:00:00.000Z",
    endsAt: "2026-02-20T14:00:00.000Z",
    submission: "draft",
    projectName: "Tidewatch",
    url: "hackos://project",
    labels: deadlineLiveLabels("en"),
    updatedAt: "2026-02-20T12:00:00.000Z",
    ...overrides,
  };
}

function accreditation(overrides: Partial<AccreditationLiveProps> = {}): AccreditationLiveProps {
  return {
    v: 1,
    kind: "accreditation",
    phase: "live",
    accredited: 412,
    eligible: 600,
    inside: 380,
    recentArrivals: 23,
    endsAt: "2026-02-20T13:00:00.000Z",
    scanUrl: "hackos://scan",
    url: "hackos://scan",
    labels: accreditationLiveLabels("en", overrides.eligible ?? 600),
    updatedAt: "2026-02-20T12:00:00.000Z",
    ...overrides,
  };
}

function allTexts(layout: Record<string, unknown>): string[] {
  return SLOTS.flatMap((slot) => texts(layout[slot]));
}

function colors(node: unknown): string[] {
  if (node === null || node === undefined || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(colors);
  const current = node as Node;
  const own = ((current.props?.modifiers as { modifier: string; args: unknown[] }[]) ?? [])
    .filter((modifier) => modifier?.modifier === "foregroundStyle")
    .map((modifier) => {
      const [color] = modifier.args;
      return typeof color === "string" ? color : JSON.stringify(color);
    });
  const image = typeof current.props?.color === "string" ? [current.props.color as string] : [];
  return [...own, ...image, ...colors(current.props?.children)];
}

type Modifier = { modifier: string; args: unknown[] };
const modifiersOf = (node: unknown) =>
  ((node as Node | undefined)?.props?.modifiers as Modifier[] | undefined) ?? [];
const modifier = (node: unknown, name: string) =>
  modifiersOf(node).find((m) => m.modifier === name)?.args[0];
const symbols = (node: unknown) => nodes(node, "Image").map((image) => image.props?.systemName);
const timers = (node: unknown) =>
  nodes(node, "Text").filter((text) => text.props?.timerInterval) as Node[];
const reduced = { colorScheme: "dark", isLuminanceReduced: true } as LiveActivityEnvironment;
const stale = { ...environment, isStale: true } as LiveActivityEnvironment;

const CALLED = {
  phase: "called",
  position: null,
  etaMinutes: null,
  roomName: "Room B",
  roomLocation: "Floor 1",
  calledAt: "2026-02-20T11:58:00.000Z",
} as const;
const IN_ROOM = { ...CALLED, phase: "in_room", calledAt: null } as const;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
});
afterEach(() => {
  jest.useRealTimers();
});

describe("queue (H38)", () => {
  it("says how many teams are ahead, about how long, and draws one bar", () => {
    const layout = QueueActivityLayout(queue({ queueTotal: 9, otherQueues: 2 }), environment);
    for (const slot of ["banner", "expandedBottom"]) {
      expect(texts(layout[slot])).toEqual([
        "Open data",
        "and 2 more queues",
        "3 teams ahead of you",
        "About",
        "12 min",
      ]);
      expect(nodes(layout[slot], "ProgressView")).toHaveLength(1);
    }
    expect(texts(layout.compactLeading)).toEqual(["4th"]);
    expect(texts(layout.compactTrailing)).toEqual(["12", "min"]);
  });

  it.each([
    [{ position: 1, queueTotal: 10 }, 10 / 11],
    [{ position: 5, queueTotal: 10 }, 6 / 11],
    [{ position: 10, queueTotal: 10 }, 1 / 11],
    // Older server, or a position outside the total: no bar rather than an invented one.
    [{ position: 4 }, null],
    [{ position: 4, queueTotal: null }, null],
    [{ position: 12, queueTotal: 10 }, null],
    [{ position: 4, queueTotal: 0 }, null],
  ])("fills the bar from the place in the queue (%o)", (overrides, expected) => {
    const layout = QueueActivityLayout(queue(overrides), environment);
    const bars = nodes(layout.banner, "ProgressView").map((bar) => bar.props?.value as number);
    const gauges = nodes(layout.minimal, "Gauge").map((gauge) => gauge.props?.value as number);
    for (const values of [bars, gauges]) {
      if (expected === null) expect(values).toEqual([]);
      else expect(values).toEqual([expect.closeTo(expected, 5)]);
    }
  });

  it.each([
    [1, "About 1 min", ["1", "min"], ["1", "min"]],
    [59, "About 59 min", ["59", "min"], ["59", "min"]],
    [60, "About 1 h", ["1", "h"], ["1", "h"]],
    [154, "About 2 h 34 min", ["2 h 34 min"], ["2", "h", "34", "min"]],
    [180, "About 3 h", ["3", "h"], ["3", "h"]],
    [181, "More than 3 h", [">3", "h"], [">3", "h"]],
  ])("writes a wait of %s min, the time in blue", (etaMinutes, sentence, compact, watch) => {
    const layout = QueueActivityLayout(queue({ etaMinutes }), environment);
    expect(texts(layout.banner).slice(2).join(" ")).toBe(sentence);
    expect(queueWaitText(queue({ etaMinutes }))?.replaceAll("\u2009", " ")).toBe(sentence);
    expect(texts(layout.compactTrailing)).toEqual(compact);
    expect(new Set(colors(layout.compactTrailing))).toEqual(new Set(["#0A84FF"]));
    expect(texts(layout.bannerSmall)).toEqual(["3 teams ahead of you", "Open data", ...watch]);
  });

  it("leads the watch with the teams ahead and the wait, without a bar", () => {
    const small = (overrides: Partial<QueueLiveProps>) =>
      QueueActivityLayout(queue({ queueTotal: 9, ...overrides }), environment).bannerSmall;
    expect(nodes(small({}), "ProgressView")).toHaveLength(0);
    // Without a figure the words take a line, and the headline keeps to one.
    for (const [overrides, words] of [
      [{ etaMinutes: null }, ["3 teams ahead of you", "Estimating…", "Open data"]],
      [{ position: 1, etaMinutes: 0 }, ["You're next", "Very soon", "Open data"]],
    ] as const) {
      expect(texts(small(overrides))).toEqual(words);
      expect(modifier(nodes(small(overrides), "Text")[0], "lineLimit")).toBe(1);
    }
    expect(modifier(nodes(small({}), "Text")[0], "lineLimit")).toBe(2);
  });

  it("keeps the figure on the right of the island when the wait is unknown", () => {
    const layout = QueueActivityLayout(queue({ etaMinutes: null }), environment);
    expect(texts(layout.banner)).toContain("Estimating…");
    expect(symbols(layout.compactLeading)).toHaveLength(1);
    expect(texts(layout.compactTrailing)).toEqual(["4th"]);

    const next = QueueActivityLayout(queue({ position: 1, etaMinutes: 0 }), environment);
    expect(texts(next.banner)).toEqual(["Open data", "You're next", "Very soon"]);
    expect(texts(next.compactTrailing)).toEqual(["1st"]);
  });

  it("turns the whole card green once called, with the room, where it is and what to do", () => {
    const layout = QueueActivityLayout(queue(CALLED), environment);
    expect(texts(layout.banner)).toEqual([
      "Open data",
      "ago",
      "Go to Room B",
      "Floor 1. Wait at the door.",
    ]);
    expect(timerBounds(timers(layout.banner)[0]).lower).toBe(CALLED.calledAt);
    expect(modifier(layout.banner, "activityBackgroundTint")).toBe("#157A34");
    expect(modifier(layout.bannerSmall, "activityBackgroundTint")).toBe("#157A34");
    expect(nodes(layout.banner, "ProgressView")).toHaveLength(0);
    expect(texts(layout.bannerSmall)).toEqual(["Go to", "Room B", "Floor 1"]);
    expect(symbols(layout.bannerSmall)).toEqual(["door.left.hand.open"]);
    expect(new Set(colors(layout.bannerSmall))).toEqual(new Set(["#FFFFFF"]));
    expect(symbols(layout.compactLeading)).toEqual(["door.left.hand.open"]);
    expect(texts(layout.compactTrailing)).toEqual(["Room B"]);
    expect(colors(layout.compactTrailing)).toEqual(["#30D158"]);

    const waiting = QueueActivityLayout(queue(), environment);
    expect(modifier(waiting.banner, "activityBackgroundTint")).toBeNull();
  });

  it("sends the team in once the judges ask for it, with no word about the door (H31)", () => {
    const layout = QueueActivityLayout(queue({ ...CALLED, letIn: true }), environment);
    expect(texts(layout.banner)).toEqual(["Open data", "ago", "Go into Room B", "Floor 1"]);
    expect(texts(layout.bannerSmall)).toEqual(["Go into", "Room B", "Floor 1"]);
  });

  it("drops the door instruction from a state that stopped being updated (H31)", () => {
    const layout = QueueActivityLayout(queue(CALLED), stale);
    expect(texts(layout.banner)).toContain("Floor 1");
    expect(allTexts(layout).join(" ")).not.toContain("door");
  });

  it("says the team is presenting, and where", () => {
    const layout = QueueActivityLayout(queue(IN_ROOM), environment);
    expect(texts(layout.banner)).toEqual(["Open data", "You're presenting", "Room B"]);
    expect(texts(layout.bannerSmall)).toEqual(["You're presenting", "Room B", "Floor 1"]);
    expect(texts(layout.compactTrailing)).toEqual(["Room B"]);
  });

  it("never shows a dangling 'Go to' or an empty island without a room", () => {
    const layout = QueueActivityLayout(
      queue({ ...CALLED, roomName: null, roomLocation: null }),
      environment,
    );
    expect(texts(layout.banner)).toEqual(["Open data", "ago", "Called", "Wait at the door"]);
    expect(texts(layout.bannerSmall)).toEqual(["Called"]);
    expect(symbols(layout.compactLeading)).toHaveLength(1);
    expect(symbols(layout.minimal)).toHaveLength(1);
  });

  it("gives the time since the call the width of its digits after a word", () => {
    const width = (language: "en" | "es", calledAt: string) => {
      const labels = queueLiveLabels(language, {
        phase: "called",
        position: null,
        otherQueues: 0,
        letIn: false,
      });
      const layout = QueueActivityLayout(queue({ ...CALLED, calledAt, labels }), environment);
      return (modifier(timers(layout.banner)[0], "frame") as { maxWidth: number }).maxWidth;
    };
    const widths = ["11:58", "11:45", "10:48"].map((at) => width("es", `2026-02-20T${at}:00.000Z`));
    expect(widths).toEqual([...new Set(widths)].sort((a, b) => a - b));
    // "2:17 ago" ends at the edge whatever the width.
    expect(width("en", "2026-02-20T11:58:00.000Z")).toBe(widths[2]);
  });

  describe("a called room is never cut (#1885)", () => {
    const LONG = "Aula Magna del edificio central de la Facultad de Informática, ala este";
    const lines = (slot: unknown, name: string) =>
      modifier(
        nodes(slot, "Text").find((text) => texts(text).join("").includes(name)),
        "lineLimit",
      );

    it.each([
      "expandedBottom",
      "banner",
      "bannerSmall",
    ])("%s: a long name gets a second line", (slot) => {
      expect(lines(QueueActivityLayout(queue(CALLED), environment)[slot], "Room B")).toBe(1);
      const long = QueueActivityLayout(queue({ ...CALLED, roomName: LONG }), environment);
      expect(lines(long[slot], LONG)).toBe(2);
    });

    it("on the watch gives up size and then the place", () => {
      const small = (roomName: string) => {
        const layout = QueueActivityLayout(queue({ ...CALLED, roomName }), environment);
        const [, room] = nodes(layout.bannerSmall, "Text");
        return {
          words: texts(layout.bannerSmall),
          size: (modifier(room, "font") as { size: number }).size,
        };
      };
      expect(small("A2.1")).toEqual({ words: ["Go to", "A2.1", "Floor 1"], size: 36 });
      const hall = small("Aula Magna");
      expect(hall.words).toEqual(["Go to", "Aula Magna", "Floor 1"]);
      const long = small(LONG);
      expect(long.words).toEqual(["Go to", LONG]);
      expect(long.size).toBeLessThan(hall.size);
      expect(hall.size).toBeLessThan(36);
    });

    it("on the watch leaves the whole width to the sentence once in the room", () => {
      const small = (state: Partial<QueueLiveProps>) =>
        QueueActivityLayout(queue(state), environment).bannerSmall;
      expect(symbols(small(CALLED))).toEqual(["door.left.hand.open"]);
      expect(symbols(small(IN_ROOM))).toEqual([]);
      expect(texts(small(IN_ROOM))[0]).toBe("You're presenting");
    });

    it.each([
      ["Room B", "Room B"],
      ["Aula Magna 3.0", "AM3.0"],
      ["Auditorium Ramón Piñeiro", "ARP"],
      ["Auditorium", "Auditorium"],
    ])("shortens %s in the island to a code that matches the door", (roomName, code) => {
      const layout = QueueActivityLayout(queue({ ...CALLED, roomName }), environment);
      expect(texts(layout.compactTrailing)).toEqual([code]);
    });
  });
});

describe("staff activity (H24, H25, H26)", () => {
  const card = (props: ActivityLiveProps, env = environment) =>
    JSON.stringify(StaffActivityLayout(props, env));

  it("is the attendees' card until it starts, on every surface, without Scan (H59)", () => {
    const props = activity({ location: "Cafeteria", startsAt: "2026-02-20T12:20:00.000Z" });
    const item = {
      name: props.name,
      category: props.category,
      location: props.location,
      startsAt: props.startsAt,
      endsAt: props.endsAt,
      labels: attendeeActivityLiveLabels("en", LUNCH.startsAt, TIME_ZONE),
    };
    expect(card(props)).toBe(JSON.stringify(AttendeeActivityLayout(attendee(item), environment)));
    expect(texts(StaffActivityLayout(props, environment).banner)).toEqual([
      "Cafeteria, 13:00",
      "Lunch",
      "Starts in",
    ]);
    expect(card(props)).not.toContain("Link");
  });

  it("is a scoreboard live: the count in its ring, of how many, the time left, and Scan", () => {
    const layout = StaffActivityLayout(
      activity({ phase: "live", scanned: 142, accredited: 180, location: "Cafeteria" }),
      environment,
    );
    expect(texts(layout.banner)).toEqual(["142", "Lunch", "of 180 people", "left"]);
    expect(timerBounds(timers(layout.banner)[0]).upper).toBe(LUNCH.endsAt);
    expect(nodes(layout.banner, "Gauge")[0]?.props?.value).toBeCloseTo(142 / 180, 5);
    expect(nodes(layout.banner, "Link")).toHaveLength(1);
    expect(texts(layout.expandedLeading)).toEqual(["142"]);
    expect(nodes(layout.expandedTrailing, "Link")).toHaveLength(1);
    expect(texts(layout.expandedBottom)).toEqual(["Lunch", "of 180 people", "left"]);
    expect(symbols(layout.compactLeading)).toEqual(["fork.knife"]);
    expect(texts(layout.compactTrailing)).toEqual(["142/180"]);
    expect(nodes(layout.minimal, "Gauge")[0]?.props?.value).toBeCloseTo(142 / 180, 5);
    // The watch counts in words, its ring is the people, and nobody scans from it.
    expect(texts(layout.bannerSmall)).toEqual(["Lunch", "142 of 180"]);
    expect(nodes(layout.bannerSmall, "ProgressView")[0]?.props?.value).toBeCloseTo(142 / 180, 5);
    expect(nodes(layout.bannerSmall, "Link")).toHaveLength(0);
  });

  it("fills the ring, never past it, when a badge is removed after its scan", () => {
    const layout = StaffActivityLayout(
      activity({ phase: "live", scanned: 200, accredited: 180 }),
      environment,
    );
    expect(nodes(layout.minimal, "Gauge")[0]?.props?.value).toBe(1);
  });

  it("shows the count alone where the ratio does not fit, or without a denominator", () => {
    const compact = (scanned: number, accredited: number | null) =>
      StaffActivityLayout(activity({ phase: "live", scanned, accredited }), environment);
    expect(texts(compact(1142, 1380).compactTrailing)).toEqual(["1142"]);
    const alone = compact(37, null);
    expect(texts(alone.compactTrailing)).toEqual(["37"]);
    expect(texts(alone.banner)).toEqual(["37", "Lunch", "Scanned", "left"]);
    expect(nodes(alone.banner, "Gauge").map((gauge) => gauge.props?.value)).toEqual([0]);
    expect(texts(alone.bannerSmall)).toEqual(["Lunch", "37 scanned"]);
    expect(symbols(alone.minimal)).toEqual(["fork.knife"]);
  });

  it("offers Scan from the start without a push, its symbol in the ring until it counts", () => {
    const layout = StaffActivityLayout(activity({ location: "Cafeteria" }), stale);
    expect(texts(layout.banner)).toEqual(["Lunch", "Cafeteria", "left"]);
    expect(symbols(layout.banner)).toContain("fork.knife");
    expect(nodes(layout.banner, "Gauge").map((gauge) => gauge.props?.value)).toEqual([0]);
    expect(nodes(layout.banner, "Link")).toHaveLength(1);
    expect(timerBounds(timers(layout.compactTrailing)[0]).upper).toBe(LUNCH.endsAt);
    expect(texts(layout.bannerSmall)).toEqual(["Lunch", "Cafeteria"]);
  });
});

describe("attendee activity (H59)", () => {
  it("leads with the name, under its place and time, and counts down to the start", () => {
    const layout = AttendeeActivityLayout(attendee(), environment);
    for (const slot of ["banner", "expandedBottom"]) {
      expect(texts(layout[slot])).toEqual(["A2.1, 13:10", "Rust workshop", "Starts in"]);
      expect(timerBounds(timers(layout[slot])[0]).upper).toBe("2026-02-20T12:10:00.000Z");
      expect(nodes(layout[slot], "ProgressView")).toHaveLength(0);
    }
    expect(texts(layout.bannerSmall)).toEqual(["Rust workshop", "A2.1", "In"]);
    expect(nodes(layout.bannerSmall, "ProgressView")[0]?.props?.value).toBe(0);
    expect(symbols(layout.compactLeading)).toEqual(["wrench.and.screwdriver"]);
    expect(timers(layout.compactTrailing)).toHaveLength(1);
  });

  it.each([
    ["live", attendee({ phase: "live", startsAt: "2026-02-20T11:40:00.000Z" }), environment],
    // At the start iOS re-renders the upcoming state as stale: live without a push.
    ["stale upcoming", attendee(), stale],
  ] as const)("%s: counts down to the end, with the bar", (_name, props, env) => {
    const layout = AttendeeActivityLayout(props, env);
    expect(texts(layout.banner)).toContain("Ends in");
    expect(allTexts(layout)).not.toContain("Starts in");
    for (const slot of ["banner", "bannerSmall"]) {
      expect(timerBounds(nodes(layout[slot], "ProgressView")[0])).toEqual({
        lower: props.startsAt,
        upper: props.endsAt,
      });
    }
    expect(timerBounds(timers(layout.compactTrailing)[0]).upper).toBe(props.endsAt);
  });

  it("leaves the watch's time whole from an hour up, without a word before it", () => {
    const startsAt = "2026-02-20T14:40:00.000Z";
    const layout = AttendeeActivityLayout(attendee({ startsAt }), environment);
    expect(texts(layout.bannerSmall)).toEqual(["Rust workshop", "A2.1"]);
    expect(timers(layout.bannerSmall)).toHaveLength(1);
  });

  it("gives a long name a second line", () => {
    const name = "How we moved a whole city's data into the open";
    const layout = AttendeeActivityLayout(attendee({ name }), environment);
    const title = nodes(layout.banner, "Text").find((text) => texts(text).includes(name));
    expect(modifier(title, "lineLimit")).toBe(2);
  });
});

describe("submission deadline (H19, H20)", () => {
  it("leads with the time left, then the draft in amber and the bar", () => {
    const layout = DeadlineActivityLayout(deadline(), environment);
    expect(texts(layout.banner)).toEqual(["Project submission", "left", "Still a draft"]);
    expect(timerBounds(timers(layout.banner)[0]).upper).toBe("2026-02-20T14:00:00.000Z");
    expect(colors(layout.banner).join()).toContain("#C93400");
    expect(timerBounds(nodes(layout.banner, "ProgressView")[0])).toEqual({
      lower: "2026-02-19T00:00:00.000Z",
      upper: "2026-02-20T14:00:00.000Z",
    });
    expect(texts(layout.bannerSmall)).toEqual(["Submission", "Draft"]);
    expect(timerBounds(nodes(layout.bannerSmall, "ProgressView")[0]).upper).toBe(
      "2026-02-20T14:00:00.000Z",
    );
    expect(symbols(layout.compactLeading)).toEqual(["tray.and.arrow.up.fill"]);
    expect(timers(layout.compactTrailing)).toHaveLength(1);
  });

  it.each([
    ["en", ["Project submission", "timer", "left", "Still a draft"]],
    ["es", ["Entrega del proyecto", "Quedan", "timer", "Sigue siendo un borrador"]],
    ["gl", ["Entrega do proxecto", "Quedan", "timer", "Segue sendo un borrador"]],
  ] as const)("%s: puts the words on their side of the timer", (language, expected) => {
    const layout = DeadlineActivityLayout(
      deadline({ labels: deadlineLiveLabels(language) }),
      environment,
    );
    const order = nodes(layout.banner, "Text").map((text) =>
      text.props?.timerInterval ? "timer" : texts(text).join(""),
    );
    expect(order).toEqual(expected);
  });

  it("colors the time, not the words around it", () => {
    const layout = DeadlineActivityLayout(deadline(), environment);
    const [timer] = timers(layout.expandedBottom);
    expect(colors(timer)).toEqual(["#0A84FF"]);
    const words = nodes(layout.expandedBottom, "Text").find((text) => texts(text).includes("left"));
    expect(colors(words)).toEqual([]);
  });

  it("turns the time left and the bar red in the last minutes", () => {
    const layout = DeadlineActivityLayout(deadline({ phase: "closing" }), environment);
    const [timer] = timers(layout.expandedBottom);
    expect(colors(timer)).toEqual(["#FF453A"]);
    expect(modifier(nodes(layout.expandedBottom, "ProgressView")[0], "tint")).toBe("#FF453A");
    expect(colors(layout.compactLeading)).toEqual(["#FF453A"]);
    expect(colors(layout.compactTrailing)).toEqual(["#FF453A"]);
  });

  it("leads with the good news once submitted", () => {
    const layout = DeadlineActivityLayout(
      deadline({ phase: "submitted", submission: "submitted" }),
      environment,
    );
    expect(texts(layout.banner)).toEqual(["Project submission", "Submitted", "Closes in"]);
    expect(texts(layout.bannerSmall)).toEqual(["Submission", "Submitted"]);
    expect(symbols(layout.bannerSmall)).toEqual(["checkmark.circle.fill"]);
    expect(nodes(layout.banner, "ProgressView")).toHaveLength(0);
    expect(symbols(layout.compactLeading)).toEqual(["checkmark.circle.fill"]);
  });

  it("shows no status for an unknown submission and no bar without the window's start", () => {
    const layout = DeadlineActivityLayout(
      deadline({ submission: null, startsAt: null }),
      environment,
    );
    expect(texts(layout.banner)).toEqual(["Project submission", "left"]);
    expect(nodes(layout.banner, "ProgressView")).toHaveLength(0);
  });
});

describe("accreditation desk (H22, H24)", () => {
  it("is a scoreboard: accredited in its ring, of how many, the time left, and Scan", () => {
    const layout = AccreditationActivityLayout(accreditation(), environment);
    expect(texts(layout.banner)).toEqual(["412", "Accreditation", "of 600 people", "left"]);
    expect(texts(layout.bannerSmall)).toEqual(["Accreditation", "412 of 600"]);
    expect(nodes(layout.banner, "Gauge")[0]?.props?.value).toBeCloseTo(412 / 600, 5);
    expect(nodes(layout.banner, "Link")[0]?.props?.destination).toBe("hackos://scan");
    expect(nodes(layout.expandedTrailing, "Link")).toHaveLength(1);
    expect(nodes(layout.bannerSmall, "Link")).toHaveLength(0);
    expect(texts(layout.compactTrailing)).toEqual(["412/600"]);
  });

  it("leaves the ring empty with nobody eligible", () => {
    const layout = AccreditationActivityLayout(accreditation({ eligible: 0 }), environment);
    expect(nodes(layout.banner, "Gauge").map((gauge) => gauge.props?.value)).toEqual([0]);
    expect(texts(layout.banner)).toContain("Accredited");
  });
});

describe("payloads of another age (#966)", () => {
  const QUEUE_SINCE = [
    "ahead",
    "place",
    "about",
    "aboutHours",
    "longWait",
    "calledAgo",
    "door",
    "presenting",
  ];
  const ACTIVITY_SINCE = ["startTime", "startsInShort", "timeLeft", "ofPeople", "ofTotal"];
  const older = <P extends { labels: object }>(props: P, since: string[]): P => ({
    ...props,
    labels: Object.fromEntries(
      Object.entries(props.labels).filter(([label]) => !since.includes(label)),
    ),
  });

  it("still says something correct from a server older than the sentences", () => {
    const banner = (props: QueueLiveProps) =>
      texts(QueueActivityLayout(older(props, QUEUE_SINCE), environment).banner);
    expect(banner(queue())).toEqual(["Open data", "Position #4", "~", "12 min"]);
    expect(banner(queue({ etaMinutes: null }))).toEqual([
      "Open data",
      "Position #4",
      "Estimating…",
    ]);
    expect(banner(queue(CALLED))).toEqual(["Open data", "Called", "Go to Room B", "Floor 1"]);
    expect(banner(queue(IN_ROOM))).toEqual(["Open data", "In room", "Room B"]);

    const staff = StaffActivityLayout(
      older(activity({ phase: "live", scanned: 142, accredited: 180 }), ACTIVITY_SINCE),
      environment,
    );
    expect(texts(staff.banner)).toEqual(["142", "Lunch", "Scanned", "Ends in"]);
    expect(texts(staff.bannerSmall)).toEqual(["Lunch", "142 scanned"]);
    const soon = StaffActivityLayout(older(activity(), ACTIVITY_SINCE), environment);
    expect(texts(soon.banner)).toEqual(["Lunch", "Starts in"]);
    const talk = AttendeeActivityLayout(
      older(attendee(), ["startTime", "startsInShort"]),
      environment,
    );
    expect(texts(talk.banner)).toEqual(["A2.1", "Rust workshop", "Starts in"]);
    const closing = DeadlineActivityLayout(
      older(deadline(), ["timeLeft", "titleShort", "draft"]),
      environment,
    );
    expect(texts(closing.banner)).toEqual(["Project submission", "Closes in", "Still a draft"]);
    expect(texts(closing.bannerSmall)).toEqual(["Project submission", "Still a draft"]);
    const desk = AccreditationActivityLayout(
      older(accreditation(), ["ofPeople", "ofTotal", "timeLeft"]),
      environment,
    );
    expect(texts(desk.banner)).toEqual(["412", "Accreditation", "Accredited"]);
  });

  it("degrades a future props version to its title instead of reading unknown fields", () => {
    const future = (kind: string, extra: object = {}) => ({ v: 2, kind, ...extra }) as never;
    const title = (layout: Record<string, unknown>) => {
      expect(Object.keys(layout).sort()).toEqual([...SLOTS].sort());
      return texts(layout.banner).filter(Boolean);
    };
    const { banner: _banner, ...rest } = QueueActivityLayout(queue(), environment);
    expect(Object.keys(rest)).toHaveLength(SLOTS.length - 1);
    expect(
      title(QueueActivityLayout(future("queue", { challengeTitle: "Open data" }), environment)),
    ).toEqual(["Open data"]);
    expect(title(StaffActivityLayout(future("activity", { name: "Lunch" }), environment))).toEqual([
      "Lunch",
    ]);
    expect(
      title(AttendeeActivityLayout(future("attendee_activity", { name: "Talk" }), environment)),
    ).toEqual(["Talk"]);
    expect(title(DeadlineActivityLayout(future("deadline"), environment))).toEqual([]);
    expect(title(AccreditationActivityLayout(future("accreditation"), environment))).toEqual([]);
  });
});

const LONG_NAME = "A very long name that must not widen the island past its edge";
type Case = [string, (env: LiveActivityEnvironment) => Record<string, unknown>];
const STATES: Case[] = [
  ["queue waiting", (env) => QueueActivityLayout(queue({ position: 123, queueTotal: 200 }), env)],
  ["queue bad numbers", (env) => QueueActivityLayout(queue({ position: Number.NaN }), env)],
  ["queue called", (env) => QueueActivityLayout(queue(CALLED), env)],
  [
    "queue called long",
    (env) => QueueActivityLayout(queue({ ...CALLED, roomName: LONG_NAME }), env),
  ],
  ["queue bad call", (env) => QueueActivityLayout(queue({ ...CALLED, calledAt: "bad" }), env)],
  ["queue in room", (env) => QueueActivityLayout(queue(IN_ROOM), env)],
  ["staff upcoming", (env) => StaffActivityLayout(activity({ name: LONG_NAME }), env)],
  [
    "staff live",
    (env) => StaffActivityLayout(activity({ phase: "live", scanned: 1142, accredited: 1380 }), env),
  ],
  ["staff no count", (env) => StaffActivityLayout(activity({ phase: "live" }), env)],
  ["attendee upcoming", (env) => AttendeeActivityLayout(attendee(), env)],
  ["attendee live", (env) => AttendeeActivityLayout(attendee({ phase: "live" }), env)],
  ["attendee no place", (env) => AttendeeActivityLayout(attendee({ location: null }), env)],
  ["attendee bad dates", (env) => AttendeeActivityLayout(attendee({ startsAt: "bad" }), env)],
  ["deadline open", (env) => DeadlineActivityLayout(deadline(), env)],
  ["deadline closing", (env) => DeadlineActivityLayout(deadline({ phase: "closing" }), env)],
  [
    "deadline submitted",
    (env) => DeadlineActivityLayout(deadline({ phase: "submitted", submission: "submitted" }), env),
  ],
  ["accreditation", (env) => AccreditationActivityLayout(accreditation(), env)],
  [
    "accreditation nobody",
    (env) => AccreditationActivityLayout(accreditation({ eligible: 0, accredited: 0 }), env),
  ],
];

describe.each(STATES)("%s: every presentation", (name, build) => {
  it("is built", () => {
    expect(Object.keys(build(environment)).sort()).toEqual([...SLOTS].sort());
  });

  it("drops the accents on the Always-On Lock Screen", () => {
    const layout = build(reduced);
    for (const slot of ["banner", "bannerSmall"]) {
      // White is the text on a tile or a button, which keeps its own dark fill.
      const hues = colors(layout[slot]).filter(
        (color) => !["#FFFFFF", "#8E8E93"].includes(color) && !color.includes("hierarchical"),
      );
      expect(hues).toEqual([]);
      expect(modifier(layout[slot], "activityBackgroundTint") ?? null).toBeNull();
    }
  });

  it("limits every text of the watch to its lines", () => {
    const small = nodes(build(environment).bannerSmall, "Text");
    expect(small.length).toBeGreaterThan(0);
    for (const text of small) {
      expect(modifiersOf(text).map((m) => m.modifier)).toContain("lineLimit");
    }
  });

  it("caps the compact and minimal slots, whatever the value (#1171)", () => {
    const caps = { compactLeading: 40, compactTrailing: 68, minimal: 36 };
    const layout = build(environment);
    for (const [slot, width] of Object.entries(caps)) {
      const frame = modifier(layout[slot], "frame") as { maxWidth: number; idealWidth?: number };
      expect(frame.maxWidth).toBe(width);
      expect(frame.idealWidth).toBeUndefined();
      expect(modifiersOf(layout[slot]).map((m) => m.modifier)).toEqual(
        expect.arrayContaining(["minimumScaleFactor", "dynamicTypeSize"]),
      );
    }
  });

  it("puts nothing in the island that refuses to shrink beside the camera (#1171)", () => {
    const fixed = (node: unknown): boolean => {
      if (node === null || node === undefined || typeof node !== "object") return false;
      if (Array.isArray(node)) return node.some(fixed);
      return (
        modifiersOf(node).some((m) => m.modifier === "fixedSize") ||
        fixed((node as Node).props?.children)
      );
    };
    const layout = build(environment);
    for (const slot of [
      "compactLeading",
      "compactTrailing",
      "minimal",
      "expandedLeading",
      "expandedTrailing",
    ]) {
      expect([slot, fixed(layout[slot])]).toEqual([slot, false]);
    }
  });

  it("counts down with the native unit renderer, and never in the minimal slot (#966)", () => {
    const layout = build(environment);
    expect(timers(layout.minimal)).toHaveLength(0);
    for (const slot of SLOTS) {
      for (const text of timers(layout[slot])) {
        if (text.props?.countsDown === false) {
          expect([name, text.props?.compactCountdown]).toEqual([name, undefined]);
          continue;
        }
        expect(["short", "full"]).toContain(text.props?.compactCountdown);
        expect(typeof text.props?.compactCountdownSize).toBe("number");
        expect(modifiersOf(text).map((m) => m.modifier)).toEqual(
          expect.arrayContaining(["lineLimit", "minimumScaleFactor"]),
        );
      }
    }
  });
});

describe("activity kind symbols (H26)", () => {
  it.each(ACTIVITY_KINDS)("draws the shared symbol of %s on both widgets", (category) => {
    const expected = [activityKind(category).symbol];
    for (const layout of [
      AttendeeActivityLayout(attendee({ category }), environment),
      StaffActivityLayout(activity({ category }), environment),
    ]) {
      expect(symbols(layout.minimal)).toEqual(expected);
      expect(symbols(layout.compactLeading)).toEqual(expected);
    }
  });
});
