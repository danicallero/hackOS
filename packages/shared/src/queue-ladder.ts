import type { LocalizedRoom } from "./localized-text.js";

/** GET /api/queue/me (H38): one row per project and queue, only the fields the screen reads. */
export interface QueueRoom extends LocalizedRoom {
  id: number;
}

export interface QueueEntry {
  entryId: number;
  repoId: number;
  challengeTitle: string;
  repoName: string;
  status: string;
  position: number | null;
  etaMinutes: number | null;
  room: QueueRoom | null;
  rooms: QueueRoom[];
}

/**
 * What the team should do now, from least to most urgent attention. Every `queue_status` the read
 * model can return lands on exactly one step (H29, H30, H31, H38).
 */
export type QueueStep = "waiting" | "getReady" | "goToDoor" | "enterNow" | "presenting" | "done";

/** Real-time signals the read model does not carry: the pre-call and "let them in" pushes. */
export interface QueueSignals {
  precalled: boolean;
  enterNotified: boolean;
}

/** Every value of the `queue_status` enum (migration 0001), including those the read model filters out. */
export const QUEUE_STATUSES = [
  "waiting",
  "called",
  "in_room",
  "presenting",
  "completed",
  "returned_to_queue",
  "no_show",
  "skipped",
  "cancelled",
  "disqualified",
] as const;

export function queueStepOf(status: string, signals: QueueSignals): QueueStep {
  switch (status) {
    case "called":
      // H31: notify_enter changes no status, so only the push says the door is open.
      return signals.enterNotified ? "enterNow" : "goToDoor";
    case "in_room":
    case "presenting":
      return "presenting";
    case "completed":
    case "no_show":
    case "cancelled":
    case "disqualified":
      return "done";
    default:
      // waiting, plus returned_to_queue and skipped, which keep their place in line.
      return signals.precalled ? "getReady" : "waiting";
  }
}

/** The order of the list: what needs the reader now first, judged teams last. */
export const QUEUE_STEP_ORDER: readonly QueueStep[] = [
  "enterNow",
  "goToDoor",
  "presenting",
  "getReady",
  "waiting",
  "done",
];

export function compareQueueEntries(
  a: { step: QueueStep; entry: QueueEntry },
  b: { step: QueueStep; entry: QueueEntry },
) {
  const byStep = QUEUE_STEP_ORDER.indexOf(a.step) - QUEUE_STEP_ORDER.indexOf(b.step);
  if (byStep !== 0) return byStep;
  const byPosition =
    (a.entry.position ?? Number.POSITIVE_INFINITY) - (b.entry.position ?? Number.POSITIVE_INFINITY);
  if (byPosition !== 0) return byPosition;
  return a.entry.entryId - b.entry.entryId;
}

/** Steps where the team is at the room: the entry is drawn as a card instead of a list row. */
export const QUEUE_CARD_STEPS: readonly QueueStep[] = ["enterNow", "goToDoor", "presenting"];

/** The team has to move now: only these breathe. */
export const URGENT_STEPS: readonly QueueStep[] = ["goToDoor", "enterNow"];

/** Keys of common.json. */
export const QUEUE_STEP_NAME = {
  waiting: "queueStepNameWaiting",
  getReady: "queueStepNameGetReady",
  goToDoor: "queueStepNameGoToDoor",
  enterNow: "queueStepNameEnterNow",
  presenting: "queueStepNamePresenting",
  done: "queueStepNameDone",
} as const satisfies Record<QueueStep, string>;

/** Past this the estimate is not worth its precision: "~+3 h". */
export const MAX_ETA_MINUTES = 180;

type EtaKey = "queueAnyMoment" | "queueEtaMinutes" | "queueEtaHours" | "queueEtaHoursMinutes";

/** The one wait-time format of every queue surface: ~10 min, ~1 h 20 min, ~+3 h. */
export function formatEtaMinutes(
  minutes: number | null,
  t: (key: EtaKey, vars?: Record<string, string>) => string,
) {
  if (minutes == null) return null;
  if (minutes <= 0) return t("queueAnyMoment");
  if (minutes < 60) return t("queueEtaMinutes", { minutes: String(minutes) });
  if (minutes > MAX_ETA_MINUTES) return t("queueEtaHours", { hours: "+3" });
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder
    ? t("queueEtaHoursMinutes", { hours: String(hours), minutes: String(remainder) })
    : t("queueEtaHours", { hours: String(hours) });
}

/** The same wait on a line without a label: "Est. wait ~10 min", or "Any moment" alone. */
export function formatEtaLine(
  minutes: number | null,
  t: (key: EtaKey | "queueEtaLine", vars?: Record<string, string>) => string,
) {
  const eta = formatEtaMinutes(minutes, t);
  return eta && (minutes ?? 0) > 0 ? t("queueEtaLine", { eta }) : eta;
}
