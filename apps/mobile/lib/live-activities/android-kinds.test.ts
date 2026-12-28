/**
 * #966 (H59 attendee, H19 deadline, H22 accreditation): the Android Live
 * Update mapping of the newer kinds — both renderings (promoted title/text/
 * chip/bar and the custom card), missing labels, the deadline's closing
 * alert, rank as the sort key — and the Android host posting them.
 */
import {
  type AccreditationLiveProps,
  type AttendeeActivityLiveProps,
  accreditationLiveLabels,
  attendeeActivityLiveLabels,
  type DeadlineLiveProps,
  deadlineLiveLabels,
} from "@hackos/shared/live-activities";
import { setEventTimeZone } from "@/lib/event-time";
import type { LiveUpdateSpec } from "@/modules/live-updates";
import {
  androidLiveUpdateId,
  parseAndroidLiveUpdateId,
  parseAndroidLiveUpdateMessage,
  toLiveUpdateSpec,
} from "./model";

const mockShow = jest.fn();
jest.mock("@/modules/live-updates", () => ({
  __esModule: true,
  default: {
    isSupported: () => true,
    canPostPromotedNotifications: () => true,
    show: (spec: unknown) => mockShow(spec),
    activeIds: () => [],
    consumeDismissals: () => ({}),
    dismiss: jest.fn(),
  },
}));

const NOW = Date.parse("2026-02-20T12:00:00.000Z");
const MIN = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();
// Local wall-clock times, as the mapping renders them.
const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

function attendee(overrides: Partial<AttendeeActivityLiveProps> = {}): AttendeeActivityLiveProps {
  return {
    v: 1,
    kind: "attendee_activity",
    phase: "upcoming",
    scheduleId: 21,
    name: "Intro to Rust",
    category: "workshop",
    location: "Room A2",
    startsAt: iso(NOW + 12 * MIN),
    endsAt: iso(NOW + 72 * MIN),
    url: "hackos://schedule/21",
    labels: attendeeActivityLiveLabels("en", iso(NOW + 12 * MIN), "Europe/Madrid"),
    updatedAt: iso(NOW),
    ...overrides,
  };
}

function deadline(overrides: Partial<DeadlineLiveProps> = {}): DeadlineLiveProps {
  return {
    v: 1,
    kind: "deadline",
    phase: "open",
    startsAt: iso(NOW - 30 * 60 * MIN),
    endsAt: iso(NOW + 6 * 60 * MIN),
    submission: "draft",
    projectName: "Tidewatch",
    url: "hackos://project",
    labels: deadlineLiveLabels("en"),
    updatedAt: iso(NOW),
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
    endsAt: iso(NOW + 47 * MIN),
    scanUrl: "hackos://scan",
    url: "hackos://scan",
    labels: accreditationLiveLabels("en", {
      eligible: overrides.eligible ?? 600,
      recentArrivals: 23,
    }),
    updatedAt: iso(NOW),
    ...overrides,
  };
}

const spec = (props: Parameters<typeof toLiveUpdateSpec>[0], previous: string | null = null) =>
  toLiveUpdateSpec(props, previous, NOW) as LiveUpdateSpec;

describe("attendee activity (H59)", () => {
  it("gives the time on the event's clock, not the phone's (H45, H47)", () => {
    setEventTimeZone("Pacific/Kiritimati");
    expect(spec(attendee()).text).toBe("Room A2, 02:12");
    setEventTimeZone(null);
  });

  it("leads with the name and counts down to the start", () => {
    const result = spec(attendee());
    const where = `Room A2, ${hhmm(NOW + 12 * MIN)}`;
    expect(result).toMatchObject({
      id: "schedule:21",
      title: "Intro to Rust",
      text: where,
      subText: "Starts in",
      countdownTo: NOW + 12 * MIN,
      tone: "accent",
      icon: "workshop",
      url: "hackos://schedule/21",
      alert: false,
      card: { header: where, headline: "Intro to Rust", detail: "Starts in {time}" },
    });
    // The chip shows the countdown itself; no action, no bar yet.
    expect(result.shortCriticalText ?? null).toBeNull();
    expect(result.action ?? null).toBeNull();
    expect(result.progress ?? null).toBeNull();
  });

  it("counts down to the end once live, with the elapsed time as the bar", () => {
    const result = spec(
      attendee({ phase: "live", startsAt: iso(NOW - 20 * MIN), endsAt: iso(NOW + 20 * MIN) }),
    );
    expect(result).toMatchObject({
      title: "Intro to Rust",
      subText: "Ends in",
      countdownTo: NOW + 20 * MIN,
      progress: { value: 50, tone: "accent" },
      card: { headline: "Intro to Rust", detail: "Ends in {time}" },
    });
  });

  it("maps categories like the iOS widget and omits missing labels", () => {
    expect(spec(attendee({ category: "deadline" })).icon).toBe("flag");
    expect(spec(attendee({ category: "activity" })).icon).toBe("sparkles");
    expect(spec(attendee({ category: "meal" })).icon).toBe("meal");
    expect(spec(attendee({ category: "other" })).icon).toBe("calendar");
    const bare = spec(
      attendee({
        phase: "live",
        labels: {} as AttendeeActivityLiveProps["labels"],
        location: null,
      }),
    );
    expect(bare.title).toBe("Intro to Rust");
    expect(bare.text).toBe(hhmm(NOW + 12 * MIN));
    expect(bare.subText).toBeNull();
    expect(bare.card?.detail).toBe("{time}");
  });
});

describe("submission deadline (H19, H20)", () => {
  it("leads with the time left, then the draft in amber and the window as the bar", () => {
    const result = spec(deadline());
    // 30 h of a 36 h window elapsed.
    expect(result).toMatchObject({
      id: "deadline",
      title: "Project submission",
      text: "Still a draft",
      subText: "Closes in",
      countdownTo: NOW + 6 * 60 * MIN,
      tone: "accent",
      icon: "submit",
      url: "hackos://project",
      alert: false,
      progress: { value: 83, tone: "accent" },
      card: {
        header: "Project submission",
        headline: "{time} left",
        headlineTone: null,
        detail: "Still a draft",
        detailTone: "warning",
      },
    });
    expect(result.shortCriticalText ?? null).toBeNull();
    expect(result.action ?? null).toBeNull();
  });

  it("shows no status for an unknown submission, never 'Still a draft'", () => {
    const result = spec(deadline({ submission: null, projectName: null }));
    expect(result.text).toBeNull();
    expect(result.card?.detail).toBeNull();
  });

  it("draws no bar without the window's start", () => {
    expect(spec(deadline({ startsAt: null })).progress).toBeNull();
  });

  it("turns red while closing and alerts only on the transition into it", () => {
    const closing = deadline({ phase: "closing", endsAt: iso(NOW + 11 * MIN) });
    expect(spec(closing, "open")).toMatchObject({
      tone: "alert",
      icon: "submit",
      alert: true,
      progress: { tone: "alert" },
      card: { headlineTone: "alert", detail: "Still a draft", detailTone: null },
    });
    expect(spec(closing, null).alert).toBe(true);
    expect(spec(closing, "closing").alert).toBe(false);
    expect(spec(deadline(), "closing").alert).toBe(false);
  });

  it("leads with the good news once submitted, keeping the time left", () => {
    const result = spec(deadline({ phase: "submitted", submission: "submitted" }), "closing");
    expect(result).toMatchObject({
      title: "Submitted",
      text: "Project submission",
      subText: "Closes in",
      countdownTo: NOW + 6 * 60 * MIN,
      tone: "go",
      icon: "check",
      alert: false,
      card: {
        header: "Project submission",
        headline: "Submitted",
        headlineTone: "go",
        detail: "Closes in {time}",
      },
    });
    expect(result.progress ?? null).toBeNull();
  });

  it("stops counting once the deadline passed and omits missing labels", () => {
    expect(spec(deadline({ endsAt: iso(NOW - MIN) })).countdownTo).toBeNull();
    const bare = spec(deadline({ labels: {} as DeadlineLiveProps["labels"] }));
    expect(bare.title).toBe("Tidewatch");
    expect(bare.subText).toBeNull();
    expect(bare.text).toBeNull();
    expect(bare.card?.headline).toBe("{time}");
    const { timeLeft: _timeLeft, ...older } = deadlineLiveLabels("en");
    expect(spec(deadline({ labels: older })).card?.headline).toBe("Closes in {time}");
  });

  it("localizes", () => {
    const result = spec(deadline({ labels: deadlineLiveLabels("gl") }));
    expect(result.text).toBe("Segue sendo un borrador");
    expect(result.card?.headline).toBe("Quedan {time}");
  });
});

describe("accreditation desk (H22, H24)", () => {
  it("leads with the people accredited, of how many, the pace, and offers Scan", () => {
    const result = spec(accreditation());
    expect(result).toMatchObject({
      id: "accreditation",
      title: "412 of 600 people",
      emphasis: "412",
      text: "23 in the last 10 min",
      subText: "Accreditation",
      shortCriticalText: "412/600",
      icon: "badge",
      tone: "accent",
      url: "hackos://scan",
      action: { label: "Scan", url: "hackos://scan" },
      progress: { value: 69, tone: "accent" },
      card: {
        header: "Accreditation",
        headline: "412",
        unit: "of 600 people",
        detail: "23 in the last 10 min",
      },
    });
    // A count in the chip: no `when` to displace it.
    expect(result.countdownTo ?? null).toBeNull();
    expect(result.countUpFrom ?? null).toBeNull();
  });

  it("omits anything whose label is missing, and reads an older server's", () => {
    const bare = spec(accreditation({ labels: {} as AccreditationLiveProps["labels"] }));
    expect(bare.title).toBe("412/600");
    expect(bare.text).toBeNull();
    expect(bare.subText).toBeNull();
    expect(bare.action).toBeNull();

    const {
      ofPeople: _ofPeople,
      pace: _pace,
      ...older
    } = accreditationLiveLabels("en", { eligible: 600, recentArrivals: 23 });
    expect(spec(accreditation({ labels: older }))).toMatchObject({
      title: "412/600 accredited",
      text: "+23 last 10 min",
    });
  });

  it("has no share without eligible people and fits a large count in the chip", () => {
    const result = spec(accreditation({ eligible: 0, accredited: 12_345_678 }));
    expect(result.progress).toBeNull();
    expect(result.title).toBe("12345678 accredited");
    expect(result.shortCriticalText).toBe("123456…");
  });

  it("localizes", () => {
    const labels = accreditationLiveLabels("es", { eligible: 600, recentArrivals: 23 });
    const result = spec(accreditation({ labels }));
    expect(result.title).toBe("412 de 600 personas");
    expect(result.text).toBe("23 en los últimos 10 min");
    expect(result.action?.label).toBe("Escanear");
  });
});

describe("rank (#966)", () => {
  it("carries the device rank to the post's sort key", () => {
    expect(spec(accreditation({ rank: 2 })).rank).toBe(2);
    expect(spec(attendee({ rank: 0 })).rank).toBe(0);
    expect(spec(deadline()).rank).toBeUndefined();
    expect(spec(deadline({ rank: -1 })).rank).toBeUndefined();
  });
});

describe("Android ids and messages for the new kinds", () => {
  it("round-trips notification ids", () => {
    for (const [kind, subject] of [
      ["attendee_activity", "schedule:21"],
      ["deadline", "deadline"],
      ["accreditation", "accreditation"],
    ] as const) {
      expect(parseAndroidLiveUpdateId(androidLiveUpdateId(kind, subject))).toEqual({
        kind,
        subject,
      });
    }
    expect(parseAndroidLiveUpdateId("schedule:x")).toBeNull();
  });

  it("accepts data pushes of every kind", () => {
    const message = (props: unknown, kind: string, subject: string) => ({
      hackosLiveUpdate: { event: "update", kind, subject, props, rank: 1 },
    });
    expect(parseAndroidLiveUpdateMessage(message(deadline(), "deadline", "deadline"))?.kind).toBe(
      "deadline",
    );
    expect(
      parseAndroidLiveUpdateMessage(message(attendee(), "attendee_activity", "schedule:21"))
        ?.subject,
    ).toBe("schedule:21");
    expect(parseAndroidLiveUpdateMessage(message(accreditation(), "unknown", "x"))).toBeNull();
  });
});

describe("host.android", () => {
  it("posts the new kinds", async () => {
    const { liveActivityHost } = require("./host.android") as typeof import("./host.android");
    mockShow.mockClear();
    const id = await liveActivityHost.start(
      { kind: "deadline", subject: "deadline", props: deadline({ rank: 1 }) },
      null,
    );
    expect(id).toBe("deadline");
    expect(mockShow).toHaveBeenCalledWith(expect.objectContaining({ id: "deadline", rank: 1 }));
    await liveActivityHost.start(
      { kind: "accreditation", subject: "accreditation", props: accreditation() },
      null,
    );
    await liveActivityHost.start(
      { kind: "attendee_activity", subject: "schedule:21", props: attendee() },
      null,
    );
    expect(mockShow).toHaveBeenCalledTimes(3);
  });
});
