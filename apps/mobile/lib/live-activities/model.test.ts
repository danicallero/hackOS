import {
  type ActivityLiveProps,
  activityLiveLabels,
  attendeeActivityLiveLabels,
  type MyLiveActivities,
  type QueueLiveProps,
  queueWaitText,
} from "@hackos/shared/live-activities";
import type { LiveUpdateSpec } from "@/modules/live-updates";
import { queueProps } from "@/test/live-activity-samples";
import {
  androidLiveUpdateId,
  type DesiredActivity,
  desiredActivities,
  liveActivityRedirectPath,
  nextPhaseBoundary,
  parseAndroidLiveUpdateId,
  parseAndroidLiveUpdateMessage,
  planReconcile,
  propsSignature,
  pruneDismissed,
  queueShare,
  toLiveUpdateSpec,
  withScannedIncrement,
} from "./model";

const LUNCH = { startsAt: "2026-02-20T12:00:00.000Z", endsAt: "2026-02-20T13:30:00.000Z" };
const lunchLabels = (language: "en" | "es", accredited: number | null) =>
  activityLiveLabels(language, { startsAt: LUNCH.startsAt, accredited }, "Europe/Madrid");

function activityProps(overrides: Partial<ActivityLiveProps> = {}): ActivityLiveProps {
  return {
    v: 1,
    kind: "activity",
    phase: "upcoming",
    activityId: 12,
    name: "Lunch",
    category: "meal",
    location: "Cafeteria",
    ...LUNCH,
    scanned: 0,
    scanUrl: "hackos://scan?activity=12",
    url: "hackos://scan?activity=12",
    labels: lunchLabels("en", overrides.accredited ?? null),
    updatedAt: "2026-02-20T11:40:00.000Z",
    ...overrides,
  };
}

const queueItem = (props = queueProps()): DesiredActivity => ({
  kind: "queue",
  subject: "judging",
  props,
});
const activityItem = (props = activityProps()): DesiredActivity => ({
  kind: "activity",
  subject: `activity:${props.activityId}`,
  props,
});

const emptyMemory = {
  signatures: new Map<string, string>(),
  dismissed: new Map<string, string>(),
  previouslyRunning: new Set<string>(),
};

describe("desiredActivities (H38, H25/H26)", () => {
  it("never wants the queue activity outside the judging window", () => {
    const response: MyLiveActivities = {
      judgingWindowOpen: false,
      queue: queueProps(),
      activities: [activityProps()],
    };
    expect(desiredActivities(response).map((item) => item.kind)).toEqual(["activity"]);
  });

  it("keys the queue by the judging subject and activities by id", () => {
    const desired = desiredActivities({
      judgingWindowOpen: true,
      queue: queueProps(),
      activities: [activityProps({ activityId: 7 })],
    });
    expect(desired.map((item) => item.subject)).toEqual(["judging", "activity:7"]);
  });

  it("skips props from an unknown contract version", () => {
    const desired = desiredActivities({
      judgingWindowOpen: true,
      queue: { ...queueProps(), v: 2 } as unknown as QueueLiveProps,
      activities: [],
    });
    expect(desired).toEqual([]);
  });
});

describe("planReconcile", () => {
  it("starts what is missing", () => {
    const plan = planReconcile([queueItem()], [], emptyMemory);
    expect(plan.start).toHaveLength(1);
    expect(plan.update).toEqual([]);
    expect(plan.end).toEqual([]);
  });

  it("updates only when the content changed, ignoring the computation time", () => {
    const props = queueProps();
    const running = [{ id: "a", kind: "queue" as const, subject: null }];
    const signatures = new Map([["queue:judging", propsSignature(props)]]);
    const same = planReconcile(
      [queueItem({ ...props, updatedAt: "2026-02-20T10:05:00.000Z" })],
      running,
      { ...emptyMemory, signatures },
    );
    expect(same.update).toEqual([]);
    const changed = planReconcile([queueItem({ ...props, position: 3 })], running, {
      ...emptyMemory,
      signatures,
    });
    expect(changed.update.map((entry) => entry.id)).toEqual(["a"]);
  });

  it("ends duplicates and surfaces the server no longer lists", () => {
    const plan = planReconcile(
      [queueItem()],
      [
        { id: "a", kind: "queue", subject: null },
        { id: "b", kind: "queue", subject: null },
        { id: "c", kind: "activity", subject: "activity:9" },
      ],
      emptyMemory,
    );
    expect(plan.end.map((surface) => surface.id).sort()).toEqual(["b", "c"]);
  });

  it("adopts a push-started staff activity whose subject is unknown", () => {
    const plan = planReconcile(
      [activityItem()],
      [{ id: "remote", kind: "activity", subject: null }],
      emptyMemory,
    );
    expect(plan.adopt).toEqual([{ id: "remote", subject: "activity:12" }]);
    expect(plan.update.map((entry) => entry.id)).toEqual(["remote"]);
    expect(plan.start).toEqual([]);
  });

  it("ends unknown surfaces nothing can adopt", () => {
    const plan = planReconcile([], [{ id: "x", kind: "activity", subject: null }], emptyMemory);
    expect(plan.end.map((surface) => surface.id)).toEqual(["x"]);
  });

  it("treats a vanished surface the server still lists as dismissed, not as missing", () => {
    const plan = planReconcile([queueItem()], [], {
      ...emptyMemory,
      previouslyRunning: new Set(["queue:judging"]),
    });
    expect(plan.start).toEqual([]);
    expect(plan.dismissed).toEqual([{ key: "queue:judging", phase: "waiting" }]);
  });

  it("keeps a dismissal until the phase changes", () => {
    const dismissed = new Map([["queue:judging", "waiting"]]);
    expect(planReconcile([queueItem()], [], { ...emptyMemory, dismissed }).start).toEqual([]);
    const called = queueItem(
      queueProps({ phase: "called", position: null, etaMinutes: null, roomName: "Room B" }),
    );
    expect(planReconcile([called], [], { ...emptyMemory, dismissed }).start).toHaveLength(1);
  });
});

describe("pruneDismissed", () => {
  it("forgets dismissals whose subject left the list or changed phase", () => {
    const pruned = pruneDismissed(
      { "queue:judging": "waiting", "activity:12": "upcoming", "activity:9": "live" },
      [queueItem(), activityItem(activityProps({ phase: "live" }))],
    );
    expect(pruned).toEqual({ "queue:judging": "waiting" });
  });
});

describe("staff counter and boundaries", () => {
  it("increments the scanned count locally", () => {
    expect(withScannedIncrement(activityProps({ scanned: 4 })).scanned).toBe(5);
  });

  it("returns the next precision or phase boundary", () => {
    const now = Date.parse("2026-02-20T11:50:00.000Z");
    expect(nextPhaseBoundary([queueItem(), activityItem()], now)).toBe(
      Date.parse("2026-02-20T11:55:00.000Z"),
    );
    expect(nextPhaseBoundary([queueItem()], now)).toBeNull();
  });
});

describe("toLiveUpdateSpec (Android, #966)", () => {
  const waiting = () => queueProps({ position: 4, queueTotal: 9, etaMinutes: 12 });
  // The thin space before a unit is the shared `duration.test.ts`'s.
  const spec = (
    props: Parameters<typeof toLiveUpdateSpec>[0],
    previous: string | null = null,
    at = "2026-02-20T12:45:00.000Z",
  ): LiveUpdateSpec =>
    JSON.parse(
      JSON.stringify(toLiveUpdateSpec(props, previous, Date.parse(at))).replaceAll("\u2009", " "),
    );

  it("says how many teams are ahead, about how long, and draws one bar (H38)", () => {
    const result = spec({
      ...waiting(),
      otherQueues: 2,
      labels: queueProps({ otherQueues: 2 }).labels,
    });
    expect(result).toMatchObject({
      id: "queue:judging",
      title: "3 teams ahead of you",
      text: "About 12 min",
      subText: "Open data and 2 more queues",
      shortCriticalText: "12 min",
      icon: "people",
      tone: "accent",
      phase: "waiting",
      progress: { value: 60, tone: "accent" },
      alert: false,
    });
    expect(result.countdownTo ?? null).toBeNull();
    expect(result.countUpFrom ?? null).toBeNull();
    expect(result.card).toEqual({
      header: "Open data",
      headerTrailing: "and 2 more queues",
      headline: "3 teams ahead of you",
      detail: "About 12 min",
      collapsed: "detail",
    });
  });

  it.each([
    [59, "59 min"],
    [60, "1 h"],
    [154, "2 h 34"],
    [181, ">3 h"],
  ])("writes a wait of %s min in the 7-character chip", (etaMinutes, expected) => {
    const props = queueProps({ etaMinutes });
    expect(spec(props).shortCriticalText).toBe(expected);
    expect(spec(props).text).toBe(queueWaitText(props)?.replaceAll("\u2009", " "));
  });

  it("puts the place in the chip when there is no figure for the wait", () => {
    expect(spec(queueProps({ etaMinutes: null }))).toMatchObject({
      title: "3 teams ahead of you",
      text: "Estimating…",
      shortCriticalText: "4th",
    });
    expect(spec(queueProps({ position: 1, etaMinutes: 0 }))).toMatchObject({
      title: "You're next",
      text: "Very soon",
      shortCriticalText: "1st",
    });
  });

  it.each([
    [{ position: 1, queueTotal: 10 }, 10 / 11],
    [{ position: 5, queueTotal: 10 }, 6 / 11],
    [{ position: 10, queueTotal: 10 }, 1 / 11],
    // Older server, or a position outside the total: no bar rather than an invented one.
    [{ position: 4 }, null],
    [{ position: 4, queueTotal: null }, null],
    [{ position: 12, queueTotal: 10 }, null],
    [{ position: 1, queueTotal: 0 }, null],
    [{ phase: "called", position: null, queueTotal: 10 }, null],
  ] as const)("fills the bar from the place in the queue (%o)", (overrides, expected) => {
    const props = queueProps(overrides);
    expect(queueShare(props)).toBe(expected);
    expect(spec(props).progress ?? null).toEqual(
      expected === null ? null : { value: Math.round(expected * 100), tone: "accent" },
    );
  });

  const calledAt = "2026-02-20T10:02:00.000Z";
  const called = {
    phase: "called",
    position: null,
    etaMinutes: null,
    roomName: "Room B",
    roomLocation: "Floor 1",
    calledAt,
  } as const;

  it("sends a called team to its room, counting up from the call", () => {
    const result = spec(queueProps(called), "waiting");
    expect(result).toMatchObject({
      title: "Go to Room B",
      emphasis: "Room B",
      text: "Floor 1. Wait at the door.",
      subText: "Open data",
      shortCriticalText: "Room B",
      countUpFrom: Date.parse(calledAt),
      tone: "go",
      icon: "door",
      alert: true,
      card: {
        header: "Open data",
        headerTrailing: "{time} ago",
        headline: "Go to Room B",
        headlineTone: "go",
        detail: "Floor 1. Wait at the door.",
      },
    });
    expect(result.countdownTo ?? null).toBeNull();
    expect(result.progress ?? null).toBeNull();
    expect(spec(queueProps(called), "called").alert).toBe(false);
  });

  it("sends the team in once the judges ask for it, without a second alert (H31)", () => {
    expect(spec(queueProps({ ...called, letIn: true }), "called")).toMatchObject({
      title: "Go into Room B",
      text: "Floor 1",
      alert: false,
    });
  });

  it("says the team is presenting, with a long room cut only in the chip", () => {
    const inRoom = { ...called, phase: "in_room", roomName: "Auditorium", calledAt: null } as const;
    const result = spec(queueProps(inRoom), "called");
    expect(result).toMatchObject({
      title: "You're presenting",
      text: "Auditorium",
      shortCriticalText: "Audito…",
      tone: "neutral",
      alert: false,
    });
    expect(result.progress ?? null).toBeNull();
  });

  it("never posts an empty chip or a dangling 'Go to' when the room is unknown", () => {
    const nowhere = { roomName: null, roomLocation: null, calledAt: null };
    expect(spec(queueProps({ ...called, ...nowhere }), "waiting")).toMatchObject({
      title: "Called",
      text: "Wait at the door",
      shortCriticalText: null,
      countUpFrom: null,
      card: { headerTrailing: null },
    });
    expect(spec(queueProps({ ...called, ...nowhere, phase: "in_room" }), "called")).toMatchObject({
      title: "You're presenting",
      text: null,
      shortCriticalText: null,
    });
  });

  it("still says something correct from a server older than the sentences", () => {
    const older = (props: QueueLiveProps): QueueLiveProps => {
      const {
        ahead: _ahead,
        place: _place,
        about: _about,
        aboutHours: _aboutHours,
        longWait: _longWait,
        calledAgo: _calledAgo,
        door: _door,
        presenting: _presenting,
        ...labels
      } = props.labels;
      return { ...props, labels };
    };
    expect(spec(older(queueProps()))).toMatchObject({
      title: "Position #4",
      text: "~12 min",
      shortCriticalText: "12 min",
    });
    expect(spec(older(queueProps(called)))).toMatchObject({
      title: "Go to Room B",
      text: "Floor 1",
      card: { headerTrailing: "Called {time}" },
    });
    expect(spec(older(queueProps({ ...called, phase: "in_room" })))).toMatchObject({
      title: "In room",
      text: "Room B",
    });
  });

  const BEFORE = "2026-02-20T11:45:00.000Z";

  it("shows an activity before its start as attendees see it, with nothing to scan (H25, H59)", () => {
    const props = activityProps();
    const { id, url, ...card } = spec(props, null, BEFORE);
    expect([id, url]).toEqual(["activity:12", "hackos://scan?activity=12"]);
    const attendee = attendeeActivityLiveLabels("en", LUNCH.startsAt, "Europe/Madrid");
    const { activityId: _id, scanned: _scanned, scanUrl: _scanUrl, ...item } = props;
    const {
      id: _attendeeId,
      url: _url,
      ...expected
    } = spec({ ...item, kind: "attendee_activity", scheduleId: 3, labels: attendee }, null, BEFORE);
    expect(card).toEqual(expected);
    expect(card).toMatchObject({
      title: "Lunch",
      countdownTo: Date.parse(LUNCH.startsAt),
      icon: "meal",
      card: { headline: "Lunch", detail: "Starts in {time}" },
    });
    expect(card.action ?? null).toBeNull();
  });

  it("offers Scan from the start, before the count is known (H25)", () => {
    const result = spec(activityProps());
    expect(result).toMatchObject({
      title: "Lunch",
      text: "Cafeteria",
      countdownTo: Date.parse(LUNCH.endsAt),
      action: { label: "Scan", url: "hackos://scan?activity=12" },
      card: { header: "Cafeteria", headline: "Lunch", detail: "{time} left" },
    });
    expect(result.shortCriticalText ?? null).toBeNull();
  });

  it("leads a live activity with the people scanned, of how many, and the time left (H24, H25)", () => {
    const result = spec(
      activityProps({ phase: "live", scanned: 142, accredited: 180 }),
      "upcoming",
    );
    expect(result).toMatchObject({
      title: "142 of 180 people",
      emphasis: "142",
      text: "Lunch",
      subText: "Cafeteria",
      shortCriticalText: "142/180",
      countdownTo: Date.parse(LUNCH.endsAt),
      progress: { value: 79, tone: "accent" },
      action: { label: "Scan", url: "hackos://scan?activity=12" },
      card: { header: "Lunch", headline: "142", unit: "of 180 people", detail: "{time} left" },
    });
  });

  it("localizes the count and shows it alone when the ratio overflows the chip", () => {
    const result = spec(
      activityProps({
        phase: "live",
        scanned: 1042,
        accredited: 1800,
        labels: lunchLabels("es", 1800),
      }),
    );
    expect(result.title).toBe("1042 de 1800 personas");
    expect(result.shortCriticalText).toBe("1042");
  });

  it("shows the count alone, and no bar, without a denominator", () => {
    const result = spec(activityProps({ phase: "live", category: "talk", scanned: 37 }));
    expect(result).toMatchObject({
      title: "37 scanned",
      text: "Lunch",
      shortCriticalText: "37",
      icon: "mic",
      progress: null,
      card: { headline: "37", unit: "scanned" },
    });
  });

  it("does not render a kind this build does not know", () => {
    expect(toLiveUpdateSpec({ ...activityProps(), kind: "future" } as never, null)).toBeNull();
  });
  it("round-trips notification ids", () => {
    expect(parseAndroidLiveUpdateId(androidLiveUpdateId("queue", "judging"))).toEqual({
      kind: "queue",
      subject: "judging",
    });
    expect(parseAndroidLiveUpdateId(androidLiveUpdateId("activity", "activity:12"))).toEqual({
      kind: "activity",
      subject: "activity:12",
    });
    expect(parseAndroidLiveUpdateId("default")).toBeNull();
  });
});

describe("parseAndroidLiveUpdateMessage", () => {
  const message = {
    hackosLiveUpdate: { event: "update", kind: "queue", subject: "judging", props: queueProps() },
  };

  it("reads the data object, a nested body and the background dataString", () => {
    expect(parseAndroidLiveUpdateMessage(message)?.event).toBe("update");
    expect(parseAndroidLiveUpdateMessage({ body: JSON.stringify(message) })?.kind).toBe("queue");
    expect(parseAndroidLiveUpdateMessage({ dataString: JSON.stringify(message) })?.subject).toBe(
      "judging",
    );
  });

  it("accepts an end without props and rejects anything else", () => {
    expect(
      parseAndroidLiveUpdateMessage({
        hackosLiveUpdate: { event: "end", kind: "activity", subject: "activity:3" },
      })?.event,
    ).toBe("end");
    expect(parseAndroidLiveUpdateMessage({ category: "queue" })).toBeNull();
    expect(parseAndroidLiveUpdateMessage({ dataString: "{not json" })).toBeNull();
    expect(
      parseAndroidLiveUpdateMessage({
        hackosLiveUpdate: { event: "update", kind: "queue", subject: "judging" },
      }),
    ).toBeNull();
  });
});

describe("liveActivityRedirectPath (deep links)", () => {
  it("opens the scanner bound to the activity", () => {
    expect(liveActivityRedirectPath("hackos://scan?activity=12")).toBe("/activities/12");
    expect(liveActivityRedirectPath("/scan?activity=7")).toBe("/activities/7");
    expect(liveActivityRedirectPath("hackos:///scan?x=1&activity=3")).toBe("/activities/3");
  });

  it("leaves other links to Expo Router", () => {
    expect(liveActivityRedirectPath("hackos://queue")).toBeNull();
    expect(liveActivityRedirectPath("hackos://scan")).toBeNull();
    expect(liveActivityRedirectPath("hackos://scan?activity=abc")).toBeNull();
    expect(liveActivityRedirectPath("hackos://scan?activity=0")).toBeNull();
    expect(liveActivityRedirectPath("https://os.hackudc.com/s/abc")).toBeNull();
  });
});
