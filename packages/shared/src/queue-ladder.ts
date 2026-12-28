import type { LocalizedRoom } from "./localized-text.js";

/** GET /api/queue/me (H38): one row per project and queue, only the fields the screen reads. */
export interface QueueRoom extends LocalizedRoom {
  id: number;
}

/** H38: teams see their place, wait and rooms once the judging starts; null without a set start. */
export interface HiddenPlaces {
  startsAt: string | null;
}

export interface QueueEntry {
  entryId: number;
  repoId: number;
  challengeTitle: string;
  repoName: string;
  status: string;
  position: number | null;
  etaMinutes: number | null;
  /** While it is set there is no place, wait or room to show. */
  hidden?: HiddenPlaces | null;
  /** Not sent by the API: `withReadAt` adds it. */
  readAt?: number;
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

/** Past this the length is not worth its precision: "More than 3 h". Its texts name the number. */
const MAX_ETA_MINUTES = 180;

const MINUTE_MS = 60_000;
/** A clock time is rounded to this, and a call closer than this gets none. */
const CLOCK_STEP_MINUTES = 5;
/** From here on a time of day would need its date. */
const DAY_MINUTES = 24 * 60;

/** The server's estimate and when this device received it, which every read has to note down. */
export interface QueueWait {
  etaMinutes?: number | null;
  readAt?: number;
}

/** `clock` writes an instant as a time of day in the EVENT's zone (H45, H47). */
export interface WaitClock {
  now: number;
  clock: (at: number) => string;
}

export function withReadAt<T extends object>(rows: T[]): Array<T & { readAt: number }> {
  const readAt = Date.now();
  return rows.map((row) => ({ ...row, readAt }));
}

/**
 * The server sends a new estimate only when the queue moves, so the minutes run down here. Once
 * they run out without a call the queue is late, and nothing says by how much: no estimate.
 */
function minutesLeft({ etaMinutes, readAt }: QueueWait, now: number): number | null {
  if (etaMinutes == null || readAt === undefined) return null;
  if (etaMinutes <= 0) return 0;
  const left = etaMinutes - Math.max(0, Math.floor((now - readAt) / MINUTE_MS));
  return left > 0 ? left : null;
}

type EtaKey =
  | "queueVerySoon"
  | "queueEtaMinutes"
  | "queueEtaHours"
  | "queueEtaHoursMinutes"
  | "queueEtaLong"
  | "queueEtaAtTime"
  | "queueEtaLine";
type EtaTranslate = (key: EtaKey, vars?: Record<string, string>) => string;

function formatMinutes(minutes: number, t: EtaTranslate) {
  if (minutes <= 0) return t("queueVerySoon");
  if (minutes < 60) return t("queueEtaMinutes", { minutes: String(minutes) });
  if (minutes > MAX_ETA_MINUTES) return t("queueEtaLong");
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder
    ? t("queueEtaHoursMinutes", { hours: String(hours), minutes: String(remainder) })
    : t("queueEtaHours", { hours: String(hours) });
}

/** The wait alone, where a line has no room for more: ~10 min, ~1 h 20 min, More than 3 h. */
export function formatEtaMinutes(wait: QueueWait, { now }: WaitClock, t: EtaTranslate) {
  const minutes = minutesLeft(wait, now);
  return minutes === null ? null : formatMinutes(minutes, t);
}

/** The call is so near that a time of day says less than "very soon". */
export function isCallClose(wait: QueueWait, now: number) {
  const minutes = minutesLeft(wait, now);
  return minutes !== null && minutes < CLOCK_STEP_MINUTES;
}

/** When the team is called, as a time of day: null without an estimate, too near for one or a day away. */
export function callClock(wait: QueueWait, { now, clock }: WaitClock) {
  const minutes = minutesLeft(wait, now);
  if (minutes === null || minutes < CLOCK_STEP_MINUTES || minutes >= DAY_MINUTES) return null;
  const step = CLOCK_STEP_MINUTES * MINUTE_MS;
  const calledAt = (wait.readAt ?? now) + (wait.etaMinutes ?? 0) * MINUTE_MS;
  return clock(Math.round(calledAt / step) * step);
}

/** The entry called first: the shortest wait, which is not always the best place. */
export function firstCalled<T extends QueueWait>(entries: readonly T[], now: number): T | null {
  const wait = (entry: T) => minutesLeft(entry, now) ?? Number.POSITIVE_INFINITY;
  return entries.reduce<T | null>(
    (first, entry) => (first && wait(first) <= wait(entry) ? first : entry),
    null,
  );
}

/** The one wait of every queue surface: "~24 min, around 17:40". */
export function formatEta(wait: QueueWait, at: WaitClock, t: EtaTranslate) {
  const eta = formatEtaMinutes(wait, at, t);
  const time = callClock(wait, at);
  return eta && time ? t("queueEtaAtTime", { eta, time }) : eta;
}

/**
 * The same on a line without a label: "Wait ~24 min, around 17:40". "Very soon" and "More than 3 h"
 * stand alone.
 */
export function formatEtaLine(wait: QueueWait, at: WaitClock, t: EtaTranslate) {
  const eta = formatEta(wait, at, t);
  const minutes = minutesLeft(wait, at.now);
  return eta && minutes && minutes <= MAX_ETA_MINUTES ? t("queueEtaLine", { eta }) : eta;
}

type HiddenKey = "queueHiddenUntil" | "queueHiddenUntilJudging";

/** What a team reads instead of its place: "You'll see your turn on Sunday 9 at 10:00". */
export function hiddenPlacesText(
  { startsAt }: HiddenPlaces,
  t: (key: HiddenKey, vars?: Record<string, string>) => string,
  format: { clock: (instant: string) => string; day: (instant: string) => string },
) {
  return startsAt
    ? t("queueHiddenUntil", { day: format.day(startsAt), time: format.clock(startsAt) })
    : t("queueHiddenUntilJudging");
}

/** `rest_ends_at` on the waiting entries of the room and queue reads (H30). */
export interface RestingEntry {
  rest_ends_at?: string | null;
}

/** 0 when the team can be called. */
export function restMinutesLeft(entry: RestingEntry, now: number): number {
  if (!entry.rest_ends_at) return 0;
  return Math.max(0, Math.ceil((Date.parse(entry.rest_ends_at) - now) / 60_000));
}

/**
 * The team a screen may name as next: the first one not resting or, when all rest, the first whose
 * rest ends, which is the one the queue calls.
 */
export function nextToCall<T extends RestingEntry>(waiting: readonly T[], now: number): T | null {
  const rested = waiting.find((entry) => restMinutesLeft(entry, now) === 0);
  if (rested) return rested;
  const endOf = (entry: T) => Date.parse(entry.rest_ends_at ?? "");
  return waiting.reduce<T | null>(
    (soonest, entry) => (soonest && endOf(soonest) <= endOf(entry) ? soonest : entry),
    null,
  );
}
