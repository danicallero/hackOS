import { deviceTimeZone } from "@hackos/shared/event-time";
import {
  ACCREDITATION_LIVE_ACTIVITY_SUBJECT,
  type ActivityLiveProps,
  accreditationLiveLabels,
  activityLiveActivitySubject,
  activityLiveLabels,
  attendeeActivityLiveActivitySubject,
  attendeeActivityLiveLabels,
  DEADLINE_LIVE_ACTIVITY_SUBJECT,
  type DeadlineLiveProps,
  deadlineLiveLabels,
  QUEUE_LIVE_ACTIVITY_SUBJECT,
  type QueueLiveProps,
  queueLiveLabels,
} from "@hackos/shared/live-activities";
import type { Language } from "@hackos/shared/locale";
import { applyDesiredActivities, endAllActivities } from "./apply";
import type { DesiredActivity } from "./model";

/**
 * DEVELOPMENT ONLY (#966): `hackos://dev/live-activity?sample=<name>` shows sample Live Activities
 * without a backend. Only reachable through `app/+native-intent.tsx` behind `__DEV__`. `-starting`
 * samples turn live on their own after a minute (H25, H59); `-long` ones are the layout worst
 * cases; `-es` and `-gl` at the end pick the language of the labels;
 * `end` removes them.
 */
const MINUTE = 60_000;

type Sample = (language: Language) => DesiredActivity[];

type Names = Record<Language, string>;
const CHALLENGE: Names = {
  en: "Best use of open data",
  es: "Mejor uso de datos abiertos",
  gl: "Mellor uso de datos abertos",
};
const LONG_CHALLENGE: Names = {
  en: "Best use of open government data for civic engagement",
  es: "Mejor uso de datos abiertos de la Administración para la participación",
  gl: "Mellor uso de datos abertos da Administración para a participación",
};
const MEAL: Names = { en: "Lunch", es: "Comida", gl: "Xantar" };
const CEREMONY: Names = { en: "Opening ceremony", es: "Inauguración", gl: "Inauguración" };
const LONG_CEREMONY: Names = {
  en: "Opening ceremony and sponsor presentations",
  es: "Inauguración y presentación de los patrocinadores",
  gl: "Inauguración e presentación dos patrocinadores",
};
const WORKSHOP: Names = { en: "Intro to Rust", es: "Taller de Rust", gl: "Obradoiro de Rust" };
const LONG_WORKSHOP: Names = {
  en: "Introduction to embedded Rust with Patatas Cuánticas SL",
  es: "Introducción a Rust embebido con Patatas Cuánticas SL",
  gl: "Introdución a Rust embebido con Patatas Cuánticas SL",
};

type QueueSample = Pick<QueueLiveProps, "phase" | "position" | "etaMinutes" | "queueTotal"> & {
  calledMinutesAgo?: number;
  letIn?: boolean;
  otherQueues?: number;
};

function queue(
  language: Language,
  { calledMinutesAgo, letIn = false, otherQueues = 2, ...sample }: QueueSample,
  long = false,
): DesiredActivity {
  const called = sample.phase !== "waiting";
  return {
    kind: "queue",
    subject: QUEUE_LIVE_ACTIVITY_SUBJECT,
    props: {
      v: 1,
      kind: "queue",
      entryId: 1,
      challengeTitle: (long ? LONG_CHALLENGE : CHALLENGE)[language],
      roomName: called ? (long ? "Auditorium Ramón Piñeiro" : "A2.1") : null,
      roomLocation: called
        ? long
          ? "Facultad de Informática, planta 2, ala este"
          : "Planta 2"
        : null,
      calledAt:
        calledMinutesAgo === undefined
          ? null
          : new Date(Date.now() - calledMinutesAgo * MINUTE).toISOString(),
      otherQueues,
      url: "hackos://queue",
      labels: queueLiveLabels(language, { ...sample, otherQueues, letIn }),
      updatedAt: new Date().toISOString(),
      ...sample,
    },
  };
}

type StaffSample = {
  phase: ActivityLiveProps["phase"];
  meal: boolean;
  startsIn?: number;
  /** Live, before the event has a number of accredited people. */
  uncounted?: boolean;
  endsIn?: number;
  long?: boolean;
};

function staff(
  language: Language,
  { phase, meal, startsIn = 18 * MINUTE, endsIn, long = false, uncounted = false }: StaffSample,
): DesiredActivity {
  const now = Date.now();
  const start = phase === "upcoming" ? now + startsIn : now - 25 * MINUTE;
  const startsAt = new Date(start).toISOString();
  const endsAt = new Date(
    endsIn === undefined ? start + (startsIn < MINUTE * 2 ? 65 : 90) * MINUTE : now + endsIn,
  ).toISOString();
  const live = phase === "live";
  const accredited = live && !uncounted ? (long ? 1380 : 180) : null;
  const id = meal ? 7 : 8;
  return {
    kind: "activity",
    subject: activityLiveActivitySubject(id),
    props: {
      v: 1,
      kind: "activity",
      phase,
      activityId: id,
      name: (long ? LONG_CEREMONY : meal ? MEAL : CEREMONY)[language],
      category: meal ? "meal" : "ceremony",
      location: long ? "Facultad de Informática, planta 2" : meal ? "Cafetería" : "A2.1",
      startsAt,
      endsAt,
      scanned: live ? (long ? 1142 : 142) : 0,
      accredited,
      scanUrl: `hackos://scan?activity=${id}`,
      url: `hackos://scan?activity=${id}`,
      labels: activityLiveLabels(language, { startsAt, accredited }, deviceTimeZone()),
      updatedAt: new Date(now).toISOString(),
    },
  };
}

const waiting: QueueSample = { phase: "waiting", position: 4, etaMinutes: 12, queueTotal: 9 };
const out = { position: null, etaMinutes: null, queueTotal: null };
const called: QueueSample = { ...out, phase: "called", calledMinutesAgo: 2 };
const inRoom: QueueSample = { ...out, phase: "in_room", calledMinutesAgo: 6 };

const QUEUE_SAMPLES: Record<string, { sample: QueueSample; long?: boolean }> = {
  "queue-waiting": { sample: waiting },
  "queue-second": { sample: { ...waiting, position: 2, etaMinutes: 70, otherQueues: 1 } },
  "queue-next": { sample: { ...waiting, position: 1, etaMinutes: 0, otherQueues: 0 } },
  "queue-estimating": { sample: { ...waiting, etaMinutes: null } },
  "queue-called": { sample: called },
  "queue-let-in": { sample: { ...called, letIn: true } },
  "queue-in-room": { sample: inRoom },
  "queue-waiting-long": {
    sample: { ...waiting, position: 128, etaMinutes: 184, queueTotal: 140 },
    long: true,
  },
  "queue-called-long": { sample: { ...called, calledMinutesAgo: 72 }, long: true },
  "queue-in-room-long": { sample: inRoom, long: true },
};

const STAFF_SAMPLES: Record<string, StaffSample> = {
  "staff-upcoming": { phase: "upcoming", meal: true },
  "staff-live": { phase: "live", meal: true },
  "staff-live-other": { phase: "live", meal: false },
  "staff-live-uncounted": { phase: "live", meal: true, uncounted: true },
  "staff-starting": { phase: "upcoming", meal: true, startsIn: MINUTE },
  "staff-upcoming-long": {
    phase: "upcoming",
    meal: false,
    startsIn: 11 * 60 * MINUTE + 47 * MINUTE,
    long: true,
  },
  "staff-upcoming-soon": { phase: "upcoming", meal: false, startsIn: 4 * MINUTE },
  "staff-live-ending": { phase: "live", meal: true, endsIn: 4 * MINUTE },
  "staff-live-long": { phase: "live", meal: false, long: true },
};

const SAMPLES: Record<string, Sample> = {
  ...Object.fromEntries(
    Object.entries(QUEUE_SAMPLES).map(([name, { sample, long }]): [string, Sample] => [
      name,
      (language) => [queue(language, sample, long)],
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(STAFF_SAMPLES).map(([name, sample]): [string, Sample] => [
      name,
      (language) => [staff(language, sample)],
    ]),
  ),
  all: (language) => [queue(language, waiting), staff(language, { phase: "live", meal: true })],
};

/**
 * Returns the route to land on when `path` was a sample link, else null. Any
 * scheme: `hackos://` also opens another installed hackOS build, which then
 * overwrites the shared App Group's layouts; `com.hackudc.os.debug://` only
 * reaches the debug build.
 */
export function handleDevLiveActivityLink(path: string): string | null {
  const match = /^(?:[a-z][a-z0-9+.-]*:)?\/*dev\/live-activity\?sample=([a-z-]+)/i.exec(
    path.trim(),
  );
  if (!match) return null;
  const [, name = "", language = "en"] = /^(.+?)(?:-(es|gl))?$/.exec(match[1]!.toLowerCase()) ?? [];
  if (name === "end") {
    void endAllActivities();
    return "/";
  }
  const sample = SAMPLES[name] ?? KIND_SAMPLES[name];
  if (sample)
    void applyDesiredActivities(sample(language as Language), { reopen: true }).catch(
      () => undefined,
    );
  return "/";
}

// ── Attendee, deadline and accreditation kinds (H59, H19, H22) ──

function attendee(
  language: Language,
  phase: "upcoming" | "live",
  startsIn = 12 * MINUTE,
  long = false,
  endsIn?: number,
): DesiredActivity {
  const now = Date.now();
  const start = phase === "upcoming" ? now + startsIn : now - 20 * MINUTE;
  const lasts = (startsIn < MINUTE * 2 ? 35 : 60) * MINUTE;
  const startsAt = new Date(start).toISOString();
  return {
    kind: "attendee_activity",
    subject: attendeeActivityLiveActivitySubject(21),
    props: {
      v: 1,
      kind: "attendee_activity",
      phase,
      scheduleId: 21,
      name: (long ? LONG_WORKSHOP : WORKSHOP)[language],
      category: "workshop",
      location: long ? "Facultad de Informática, planta 2" : "A2.1",
      startsAt,
      endsAt: new Date(endsIn === undefined ? start + lasts : now + endsIn).toISOString(),
      url: "hackos://schedule/21",
      labels: attendeeActivityLiveLabels(language, startsAt, deviceTimeZone()),
      rank: 0,
      updatedAt: new Date(now).toISOString(),
    },
  };
}

function deadline(
  language: Language,
  phase: DeadlineLiveProps["phase"],
  submission: DeadlineLiveProps["submission"],
  long = false,
  endsIn?: number,
): DesiredActivity {
  const now = Date.now();
  const endsAt =
    now +
    (endsIn ??
      (phase === "closing"
        ? 19 * MINUTE
        : long
          ? 22 * 60 * MINUTE + 45 * MINUTE
          : 2 * 60 * MINUTE + 41 * MINUTE));
  return {
    kind: "deadline",
    subject: DEADLINE_LIVE_ACTIVITY_SUBJECT,
    props: {
      v: 1,
      kind: "deadline",
      phase,
      startsAt: new Date(endsAt - 36 * 60 * MINUTE).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      submission,
      projectName: submission
        ? long
          ? "BlackVault: zero-trust secrets vault"
          : "Tidewatch"
        : null,
      url: "hackos://project",
      labels: deadlineLiveLabels(language),
      rank: 1,
      updatedAt: new Date(now).toISOString(),
    },
  };
}

function accreditation(language: Language, long = false, endsIn = 47 * MINUTE): DesiredActivity {
  const now = Date.now();
  const eligible = long ? 1600 : 600;
  const recentArrivals = long ? 123 : 18;
  return {
    kind: "accreditation",
    subject: ACCREDITATION_LIVE_ACTIVITY_SUBJECT,
    props: {
      v: 1,
      kind: "accreditation",
      phase: "live",
      accredited: long ? 1412 : 412,
      eligible,
      inside: long ? 1380 : 380,
      recentArrivals,
      endsAt: new Date(now + endsIn).toISOString(),
      scanUrl: "hackos://scan",
      url: "hackos://scan",
      labels: accreditationLiveLabels(language, eligible),
      rank: 0,
      updatedAt: new Date(now).toISOString(),
    },
  };
}

const KIND_SAMPLES: Record<string, Sample> = {
  "attendee-upcoming": (language) => [attendee(language, "upcoming")],
  "attendee-upcoming-hours": (language) => [attendee(language, "upcoming", 160 * MINUTE)],
  "attendee-live": (language) => [attendee(language, "live")],
  "attendee-live-ending": (language) => [attendee(language, "live", undefined, false, 4 * MINUTE)],
  "attendee-upcoming-soon": (language) => [attendee(language, "upcoming", 4 * MINUTE)],
  "attendee-starting": (language) => [attendee(language, "upcoming", MINUTE)],
  "attendee-upcoming-long": (language) => [
    attendee(language, "upcoming", 14 * 60 * MINUTE + 23 * MINUTE, true),
  ],
  "attendee-live-long": (language) => [attendee(language, "live", 12 * MINUTE, true)],
  "deadline-open": (language) => [deadline(language, "open", "draft")],
  "deadline-open-unknown": (language) => [deadline(language, "open", null)],
  "deadline-last-five": (language) => [
    deadline(language, "closing", "draft", false, 5 * MINUTE - 5_000),
  ],
  "deadline-last-minute": (language) => [deadline(language, "closing", "draft", false, 55_000)],
  "deadline-last-seconds": (language) => [deadline(language, "closing", "draft", false, 25_000)],
  "deadline-submitted-soon": (language) => [
    deadline(language, "submitted", "submitted", false, 4 * MINUTE),
  ],
  "deadline-closing": (language) => [deadline(language, "closing", "draft")],
  "deadline-submitted": (language) => [deadline(language, "submitted", "submitted")],
  "deadline-open-long": (language) => [deadline(language, "open", "draft", true)],
  "deadline-closing-long": (language) => [deadline(language, "closing", "draft", true)],
  "deadline-submitted-long": (language) => [deadline(language, "submitted", "submitted", true)],
  accreditation: (language) => [accreditation(language)],
  "accreditation-ending": (language) => [accreditation(language, false, 4 * MINUTE)],
  "accreditation-long": (language) => [accreditation(language, true)],
};
