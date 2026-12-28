import { type ActivityKind, toActivityKind } from "@hackos/shared/activity-kinds";
import { formatMinutes } from "@hackos/shared/duration";
import {
  ACCREDITATION_LIVE_ACTIVITY_SUBJECT,
  type AccreditationLiveProps,
  type ActivityLiveProps,
  type AndroidLiveUpdateMessage,
  type AttendeeActivityLiveProps,
  activityLiveActivitySubject,
  attendeeActivityLiveActivitySubject,
  DEADLINE_LIVE_ACTIVITY_SUBJECT,
  type DeadlineLiveProps,
  LIVE_ACTIVITY_KINDS,
  LIVE_ACTIVITY_PROPS_VERSION,
  LIVE_ETA_MAX_MINUTES,
  LIVE_TIME_SLOT,
  type LiveActivityKind,
  type LiveActivityProps,
  type MyLiveActivities,
  nextCountdownBoundary,
  QUEUE_LIVE_ACTIVITY_SUBJECT,
  type QueueLiveProps,
  queueWaitText,
} from "@hackos/shared/live-activities";
import { formatEventTime } from "@/lib/event-time";
import type {
  LiveUpdateGlyph,
  LiveUpdateProgress,
  LiveUpdateSpec,
  LiveUpdateTone,
} from "@/modules/live-updates";

/**
 * Pure Live Activity / Live Update logic (#966; H38 queue, H25/H26 staff
 * activities): which system surfaces should exist, how they map onto the
 * platform renderers and which deep links they open. No native imports, so
 * it is unit tested directly (`model.test.ts`).
 */

export interface DesiredActivity {
  kind: LiveActivityKind;
  subject: string;
  props: LiveActivityProps;
}

/** One running system surface; `subject` is null when the app cannot tell (iOS push-to-start). */
export interface RunningActivity {
  id: string;
  kind: LiveActivityKind;
  subject: string | null;
}

export interface ReconcilePlan {
  start: DesiredActivity[];
  update: { id: string; desired: DesiredActivity }[];
  end: RunningActivity[];
  adopt: { id: string; subject: string }[];
  dismissed: { key: string; phase: string }[];
}

export function liveActivityKey(kind: LiveActivityKind, subject: string): string {
  return `${kind}:${subject}`;
}

function isProps(value: unknown): value is LiveActivityProps {
  if (!value || typeof value !== "object") return false;
  const props = value as Partial<LiveActivityProps>;
  return (
    props.v === LIVE_ACTIVITY_PROPS_VERSION &&
    (Object.values(LIVE_ACTIVITY_KINDS) as unknown[]).includes(props.kind)
  );
}

/**
 * The surfaces the server wants for this device. The queue one never exists
 * outside the judging window (H38), and unknown props versions are skipped
 * rather than rendered half-understood.
 */
export function desiredActivities(response: MyLiveActivities): DesiredActivity[] {
  const desired: DesiredActivity[] = [];
  if (response.judgingWindowOpen && response.queue && isProps(response.queue)) {
    desired.push({
      kind: LIVE_ACTIVITY_KINDS.QUEUE,
      subject: QUEUE_LIVE_ACTIVITY_SUBJECT,
      props: response.queue,
    });
  }
  for (const activity of response.activities) {
    if (!isProps(activity)) continue;
    desired.push({
      kind: LIVE_ACTIVITY_KINDS.ACTIVITY,
      subject: activityLiveActivitySubject(activity.activityId),
      props: activity,
    });
  }
  // H59, H19, H22 kinds: optional fields, absent on older servers.
  for (const item of response.attendeeActivities ?? []) {
    if (!isProps(item)) continue;
    desired.push({
      kind: LIVE_ACTIVITY_KINDS.ATTENDEE_ACTIVITY,
      subject: attendeeActivityLiveActivitySubject(item.scheduleId),
      props: item,
    });
  }
  if (response.deadline && isProps(response.deadline)) {
    desired.push({
      kind: LIVE_ACTIVITY_KINDS.DEADLINE,
      subject: DEADLINE_LIVE_ACTIVITY_SUBJECT,
      props: response.deadline,
    });
  }
  if (response.accreditation && isProps(response.accreditation)) {
    desired.push({
      kind: LIVE_ACTIVITY_KINDS.ACCREDITATION,
      subject: ACCREDITATION_LIVE_ACTIVITY_SUBJECT,
      props: response.accreditation,
    });
  }
  return rankedWithinLimit(desired, response.maxConcurrent);
}

/**
 * The server already ranks the set and cuts it to the device's
 * `maxConcurrent` when sent `deviceId`; this keeps the device within the
 * limit even so, the most important first (`rank` 0; unranked last, in
 * response order).
 */
function rankedWithinLimit(
  desired: DesiredActivity[],
  maxConcurrent: number | undefined,
): DesiredActivity[] {
  const rankOf = (item: DesiredActivity) =>
    typeof item.props.rank === "number" ? item.props.rank : Number.POSITIVE_INFINITY;
  const ranked = desired
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rankOf(a.item) - rankOf(b.item) || a.index - b.index)
    .map(({ item }) => item);
  return typeof maxConcurrent === "number" && Number.isFinite(maxConcurrent) && maxConcurrent >= 1
    ? ranked.slice(0, Math.floor(maxConcurrent))
    : ranked;
}

/** Content identity, ignoring the server's computation timestamp. */
export function propsSignature(props: LiveActivityProps): string {
  const { updatedAt: _updatedAt, ...rest } = props;
  return JSON.stringify(rest);
}

/**
 * Nearest-state reconciliation between the server's list and the surfaces
 * running on the device. Exactly one surface per (kind, subject): missing ones
 * start unless the user dismissed them, changed ones update, duplicates and
 * ones the server dropped end. iOS cannot read a push-started activity's
 * props, so an unidentified staff activity is adopted by a listed subject that
 * has no surface yet — the immediate update makes its content correct either
 * way — and ended when there is none left to adopt it.
 */
export function planReconcile(
  desired: DesiredActivity[],
  running: RunningActivity[],
  memory: {
    signatures: ReadonlyMap<string, string>;
    dismissed: ReadonlyMap<string, string>;
    previouslyRunning: ReadonlySet<string>;
  },
): ReconcilePlan {
  const plan: ReconcilePlan = { start: [], update: [], end: [], adopt: [], dismissed: [] };
  const byKey = new Map<string, RunningActivity[]>();
  const unknown: RunningActivity[] = [];
  for (const surface of running) {
    const subject =
      surface.subject ?? (surface.kind === "queue" ? QUEUE_LIVE_ACTIVITY_SUBJECT : null);
    if (subject === null) {
      unknown.push(surface);
      continue;
    }
    const key = liveActivityKey(surface.kind, subject);
    byKey.set(key, [...(byKey.get(key) ?? []), { ...surface, subject }]);
  }

  const wanted = new Set<string>();
  for (const item of desired) {
    const key = liveActivityKey(item.kind, item.subject);
    wanted.add(key);
    const surfaces = byKey.get(key) ?? [];
    let primary = surfaces[0];
    if (!primary) {
      const adoptIndex = unknown.findIndex((surface) => surface.kind === item.kind);
      if (adoptIndex >= 0) {
        primary = { ...unknown[adoptIndex]!, subject: item.subject };
        unknown.splice(adoptIndex, 1);
        plan.adopt.push({ id: primary.id, subject: item.subject });
        plan.update.push({ id: primary.id, desired: item });
        continue;
      }
    }
    if (!primary) {
      // A dismissal holds until the state meaningfully changes (the team is
      // called, the activity goes live) or the subject leaves the list.
      if (memory.dismissed.get(key) === item.props.phase) continue;
      if (memory.previouslyRunning.has(key) && !memory.dismissed.has(key)) {
        // It ran a moment ago and the server still lists it: the person
        // swiped it away (Dynamic Island / Lock Screen, or Android 14+).
        plan.dismissed.push({ key, phase: item.props.phase });
        continue;
      }
      plan.start.push(item);
      continue;
    }
    if (memory.signatures.get(key) !== propsSignature(item.props)) {
      plan.update.push({ id: primary.id, desired: item });
    }
    plan.end.push(...surfaces.slice(1));
  }

  for (const [key, surfaces] of byKey) {
    if (!wanted.has(key)) plan.end.push(...surfaces);
  }
  plan.end.push(...unknown);
  return plan;
}

/** Dismissed keys stay suppressed only while the server keeps listing them. */
export function pruneDismissed(
  dismissed: Record<string, string>,
  desired: DesiredActivity[],
): Record<string, string> {
  const phases = new Map(
    desired.map((item) => [liveActivityKey(item.kind, item.subject), item.props.phase]),
  );
  return Object.fromEntries(
    Object.entries(dismissed).filter(([key, phase]) => phases.get(key) === phase),
  );
}

/** Local optimistic counter after a first-time scan in the bound activity (H25/H26). */
export function withScannedIncrement(props: ActivityLiveProps): ActivityLiveProps {
  return { ...props, scanned: props.scanned + 1 };
}

/**
 * Next instant a surface changes phase or ends on its own (an activity or
 * schedule item starting or ending, the deadline, the accreditation window),
 * or its countdown reaches a native timer format boundary (#966: the hour,
 * one-digit minutes, ten minutes, five minutes, a minute, ten seconds; see
 * `nextCountdownBoundary`), so the foreground app can refresh then instead of
 * polling (the caller's timer already waits a second past it, once the native
 * timer text has rolled over).
 */
export function nextPhaseBoundary(desired: DesiredActivity[], now: number): number | null {
  let next: number | null = null;
  const consider = (at: number) => {
    if (Number.isFinite(at) && at > now && (next === null || at < next)) next = at;
  };
  for (const item of desired) {
    const props = item.props;
    const instants =
      props.kind === "activity" || props.kind === "attendee_activity"
        ? [props.startsAt, props.endsAt]
        : props.kind === "deadline" || props.kind === "accreditation"
          ? [props.endsAt]
          : [];
    for (const iso of instants) consider(Date.parse(iso));
    if (props.kind === "activity" || props.kind === "attendee_activity") {
      const start = Date.parse(props.startsAt);
      const target = now < start ? props.startsAt : props.endsAt;
      const at = nextCountdownBoundary(target, now);
      if (at !== null) consider(at);
    } else if (props.kind === "deadline" || props.kind === "accreditation") {
      const at = nextCountdownBoundary(props.endsAt, now);
      if (at !== null) consider(at);
    }
  }
  return next;
}

export function androidLiveUpdateId(kind: LiveActivityKind, subject: string): string {
  return kind === "queue" ? liveActivityKey(kind, subject) : subject;
}

export function parseAndroidLiveUpdateId(
  id: string,
): { kind: LiveActivityKind; subject: string } | null {
  if (id.startsWith("queue:")) return { kind: "queue", subject: id.slice("queue:".length) };
  if (/^activity:\d+$/.test(id)) return { kind: "activity", subject: id };
  if (/^schedule:\d+$/.test(id)) return { kind: "attendee_activity", subject: id };
  if (id === DEADLINE_LIVE_ACTIVITY_SUBJECT) return { kind: "deadline", subject: id };
  if (id === ACCREDITATION_LIVE_ACTIVITY_SUBJECT) return { kind: "accreditation", subject: id };
  return null;
}

/** Android shows the whole chip text only up to 7 characters (96dp chip). */
const CHIP_MAX = 7;

function chip(value: string): string {
  return value.length <= CHIP_MAX ? value : `${value.slice(0, CHIP_MAX - 1)}…`;
}

function clock(iso: string): string {
  return formatEventTime(iso, "en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** "Main hall, 18:00". */
function placeAndTime(location: string | null, startsAt: string): string {
  return [location, clock(startsAt)].filter(Boolean).join(", ");
}

function lowerFirst(text: string): string {
  return `${text.charAt(0).toLocaleLowerCase()}${text.slice(1)}`;
}

/** A finite, non-negative whole count, or null (mirrors the iOS widget). */
function count(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

function shareProgress(share: number, tone: LiveUpdateTone = "accent"): LiveUpdateProgress {
  return { value: Math.round(Math.min(1, Math.max(0, share)) * 100), tone };
}

function elapsedShare(
  startsAt: string | null | undefined,
  endsAt: string,
  now: number,
): number | null {
  const start = startsAt ? Date.parse(startsAt) : Number.NaN;
  const end = Date.parse(endsAt);
  return end > start ? (now - start) / (end - start) : null;
}

function futureInstant(iso: string, now: number): number | null {
  const at = Date.parse(iso);
  return Number.isFinite(at) && at > now ? at : null;
}

/**
 * How far a waiting team is through the line (H38), as on iOS: #1 of 10 → 10/11 and #10 of 10
 * → 1/11, so the bar is never empty or full.
 */
export function queueShare(props: QueueLiveProps): number | null {
  const total = count(props.queueTotal);
  const position = count(props.position);
  if (props.phase !== "waiting" || total === null || position === null) return null;
  return position >= 1 && position <= total ? (total - position + 1) / (total + 1) : null;
}

/** "12 min", "2 h 34", ">3 h": the wait in the chip, as in the compact Dynamic Island. */
function chipWait(etaMinutes: number | null): string | null {
  if (!etaMinutes) return null;
  if (etaMinutes > LIVE_ETA_MAX_MINUTES) return `>${formatMinutes(LIVE_ETA_MAX_MINUTES)}`;
  const text = formatMinutes(Math.max(1, Math.round(etaMinutes)));
  return etaMinutes < 60 ? text : text.replace(/\smin$/, "");
}

function queueSpec(props: QueueLiveProps, previousPhase: string | null): LiveUpdateSpec {
  const { labels } = props;
  const base = {
    id: androidLiveUpdateId("queue", QUEUE_LIVE_ACTIVITY_SUBJECT),
    url: props.url,
    phase: props.phase,
    subText: props.challengeTitle,
  };
  const room = props.roomName ?? "";

  if (props.phase === "called") {
    // No room yet: never a dangling "Go to".
    const title = room ? `${labels.goTo} ${room}` : (labels.called ?? labels.goTo);
    const { roomLocation: location } = props;
    const { door } = labels;
    const where = location && door ? `${location}. ${door}.` : location || door || null;
    const calledAt = props.calledAt ? Date.parse(props.calledAt) : Number.NaN;
    const since = Number.isFinite(calledAt) ? calledAt : null;
    return {
      ...base,
      tone: "go",
      icon: "door",
      title,
      emphasis: room || null,
      text: where,
      countUpFrom: since,
      // An empty chip would be a blank pill.
      shortCriticalText: room ? chip(room) : null,
      card: {
        header: props.challengeTitle,
        headerTrailing:
          since === null
            ? null
            : (labels.calledAgo ?? (labels.called ? `${labels.called} ${LIVE_TIME_SLOT}` : null)),
        headline: title,
        headlineTone: "go",
        detail: where,
        collapsed: "detail",
      },
      alert: previousPhase !== "called",
    };
  }

  if (props.phase === "in_room") {
    const title = labels.presenting ?? labels.inRoom;
    return {
      ...base,
      tone: "neutral",
      icon: "people",
      title,
      text: room || null,
      shortCriticalText: room ? chip(room) : null,
      card: {
        header: props.challengeTitle,
        headline: title,
        detail: room || null,
        collapsed: "detail",
      },
      alert: false,
    };
  }

  const wait = queueWaitText(props);
  const position = count(props.position);
  const place = labels.place ?? (position === null ? null : `#${position}`);
  const title =
    labels.ahead ?? (place ? `${labels.position} ${place}` : (wait ?? props.challengeTitle));
  const share = queueShare(props);
  return {
    ...base,
    tone: "accent",
    icon: "people",
    title,
    text: wait === title ? null : wait,
    subText: [props.challengeTitle, labels.moreQueues].filter(Boolean).join(" "),
    shortCriticalText: chipWait(props.etaMinutes) ?? place,
    progress: share === null ? null : shareProgress(share),
    card: {
      header: props.challengeTitle,
      headerTrailing: labels.moreQueues,
      headline: title,
      detail: wait === title ? null : wait,
      collapsed: "detail",
    },
    alert: false,
  };
}

/** H26: keyed by the shared table, so a new kind does not compile without a glyph. */
export const ACTIVITY_KIND_GLYPHS: Record<ActivityKind, LiveUpdateGlyph> = {
  activity: "sparkles",
  meal: "meal",
  games: "games",
  workshop: "workshop",
  talk: "mic",
  ceremony: "star",
  deadline: "flag",
  other: "calendar",
};

function activityGlyph(category: string, unknown: LiveUpdateGlyph): LiveUpdateGlyph {
  const kind = toActivityKind(category);
  return kind ? ACTIVITY_KIND_GLYPHS[kind] : unknown;
}

/**
 * H59, H25: an activity as its audience sees it, counting down to the start and then to the end
 * with the elapsed time as the bar. Whoever can scan it sees this same card until it starts.
 */
function eventSpec(
  props: ActivityLiveProps | AttendeeActivityLiveProps,
  { id, icon, live }: { id: string; icon: LiveUpdateGlyph; live: boolean },
  now: number,
): LiveUpdateSpec {
  const labels = props.labels ?? ({} as Partial<AttendeeActivityLiveProps["labels"]>);
  const caption = (live ? labels.endsIn : labels.startsIn) ?? null;
  const where = placeAndTime(props.location, props.startsAt);
  const elapsed = live ? elapsedShare(props.startsAt, props.endsAt, now) : null;
  return {
    id,
    url: props.url,
    phase: props.phase,
    tone: "accent",
    icon,
    alert: false,
    title: props.name,
    text: where,
    subText: caption,
    countdownTo: futureInstant(live ? props.endsAt : props.startsAt, now),
    progress: elapsed === null ? null : shareProgress(elapsed),
    card: {
      header: where,
      headline: props.name,
      detail: [caption, LIVE_TIME_SLOT].filter(Boolean).join(" "),
      collapsed: "detail",
    },
  };
}

/**
 * H22, H24, H25: what whoever scans needs, the count, the time left and Scan. A null count is not
 * known yet, and the name leads.
 */
function scoreSpec(
  props: ActivityLiveProps | AccreditationLiveProps,
  item: {
    id: string;
    icon: LiveUpdateGlyph;
    name: string;
    place: string | null;
    count: number | null;
    total: number | null;
    /** The older "scanned", without the denominator's own words. */
    unit: string | undefined;
  },
  now: number,
): LiveUpdateSpec {
  const labels: Partial<ActivityLiveProps["labels"]> = props.labels ?? {};
  const { name, place, count: value, total } = item;
  const base = {
    id: item.id,
    url: props.url,
    phase: props.phase,
    tone: "accent" as const,
    icon: item.icon,
    alert: false,
    countdownTo: futureInstant(props.endsAt, now),
    action: labels.scan ? { label: labels.scan, url: props.scanUrl } : null,
  };
  const detail = labels.timeLeft ?? (labels.endsIn ? `${labels.endsIn} ${LIVE_TIME_SLOT}` : null);
  if (value === null) {
    return {
      ...base,
      title: name,
      text: place,
      card: { header: place ?? "", headline: name, detail },
    };
  }
  const ratio = total ? `${value}/${total}` : String(value);
  const headline = labels.ofPeople ? String(value) : ratio;
  const unit = labels.ofPeople ?? (item.unit ? lowerFirst(item.unit) : null);
  return {
    ...base,
    title: [headline, unit].filter(Boolean).join(" "),
    emphasis: String(value),
    text: name,
    subText: place,
    shortCriticalText: ratio.length <= CHIP_MAX ? ratio : chip(String(value)),
    progress: total ? shareProgress(value / total) : null,
    card: { header: name, headline, unit, detail: detail ?? place },
  };
}

/** H25/H26: the audience's card until the activity starts, then the count. */
function activitySpec(props: ActivityLiveProps, now: number): LiveUpdateSpec {
  const id = androidLiveUpdateId("activity", activityLiveActivitySubject(props.activityId));
  const icon = activityGlyph(props.category, "calendar");
  const upcoming = props.phase === "upcoming";
  if (upcoming && Date.parse(props.startsAt) > now) {
    return eventSpec(props, { id, icon, live: false }, now);
  }
  return scoreSpec(
    props,
    {
      id,
      icon,
      name: props.name,
      place: props.location,
      count: upcoming ? null : (count(props.scanned) ?? 0),
      total: count(props.accredited),
      unit: props.labels.scanned,
    },
    now,
  );
}

/** H59: no action, the whole surface opens the schedule item. */
function attendeeSpec(props: AttendeeActivityLiveProps, now: number): LiveUpdateSpec {
  const id = androidLiveUpdateId(
    "attendee_activity",
    attendeeActivityLiveActivitySubject(props.scheduleId),
  );
  const icon = activityGlyph(props.category, "calendar");
  return eventSpec(props, { id, icon, live: props.phase === "live" }, now);
}

/**
 * H19/H20 submission deadline: the time left leads, red in the last minutes,
 * with the hacking window as the bar; once submitted, that is what leads. Only
 * the transition into `closing` alerts. A null submission is unknown and shows
 * no status, never "Still a draft".
 */
function deadlineSpec(
  props: DeadlineLiveProps,
  previousPhase: string | null,
  now: number,
): LiveUpdateSpec {
  const labels = props.labels ?? ({} as Partial<DeadlineLiveProps["labels"]>);
  const closing = props.phase === "closing";
  const submitted = props.phase === "submitted";
  const tone: LiveUpdateTone = submitted ? "go" : closing ? "alert" : "accent";
  const name = labels.title ?? props.projectName ?? "";
  const closesIn = [labels.closesIn, LIVE_TIME_SLOT].filter(Boolean).join(" ");
  const base = {
    id: androidLiveUpdateId("deadline", DEADLINE_LIVE_ACTIVITY_SUBJECT),
    url: props.url,
    phase: props.phase,
    tone,
    icon: submitted ? ("check" as const) : ("submit" as const),
    subText: labels.closesIn ?? null,
    countdownTo: futureInstant(props.endsAt, now),
    alert: closing && previousPhase !== "closing",
  };

  if (submitted) {
    const title = labels.submitted ?? name;
    return {
      ...base,
      title,
      text: title === name ? null : name,
      card: { header: name, headline: title, headlineTone: "go", detail: closesIn },
    };
  }

  const status = (props.submission === "draft" ? labels.notSubmitted : null) ?? null;
  const elapsed = elapsedShare(props.startsAt, props.endsAt, now);
  return {
    ...base,
    title: name,
    text: status,
    progress: elapsed === null ? null : shareProgress(elapsed, tone),
    card: {
      header: name,
      headline: labels.timeLeft ?? closesIn,
      headlineTone: closing ? "alert" : null,
      detail: status,
      detailTone: closing ? null : "warning",
    },
  };
}

/** H22 accreditation desk; Scan opens the accreditation scanner. */
function accreditationSpec(props: AccreditationLiveProps, now: number): LiveUpdateSpec {
  return scoreSpec(
    props,
    {
      id: androidLiveUpdateId("accreditation", ACCREDITATION_LIVE_ACTIVITY_SUBJECT),
      icon: "badge",
      name: props.labels?.title ?? "",
      place: null,
      count: count(props.accredited) ?? 0,
      total: count(props.eligible),
      unit: props.labels?.accredited,
    },
    now,
  );
}

/**
 * Props → Android Live Update (#966; H38 queue, H25/H26 staff, H59
 * attendee, H19 deadline, H22 accreditation). The queue alerts (heads-up and
 * sound) only on the transition into "called" and the deadline only on the
 * one into "closing"; every other post is silent. `rank` orders the posts.
 */
export function toLiveUpdateSpec(
  props: LiveActivityProps,
  previousPhase: string | null,
  now = Date.now(),
): LiveUpdateSpec | null {
  const spec =
    props.kind === "queue"
      ? queueSpec(props, previousPhase)
      : props.kind === "activity"
        ? activitySpec(props, now)
        : props.kind === "attendee_activity"
          ? attendeeSpec(props, now)
          : props.kind === "deadline"
            ? deadlineSpec(props, previousPhase, now)
            : props.kind === "accreditation"
              ? accreditationSpec(props, now)
              : null;
  if (!spec) return null;
  return typeof props.rank === "number" && Number.isFinite(props.rank) && props.rank >= 0
    ? { ...spec, rank: Math.floor(props.rank) }
    : spec;
}

/**
 * Extracts the Live Update message from an Expo push's data. Depending on the
 * delivery path the data arrives as an object, nested under `body`, or as the
 * `dataString` JSON that the background notification task receives.
 */
export function parseAndroidLiveUpdateMessage(
  raw: unknown,
): AndroidLiveUpdateMessage["hackosLiveUpdate"] | null {
  const candidates: unknown[] = [raw];
  if (raw && typeof raw === "object") {
    const record = raw as Record<string, unknown>;
    candidates.push(record.body, record.dataString, record.data);
  }
  for (const candidate of candidates) {
    let value = candidate;
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        continue;
      }
    }
    if (!value || typeof value !== "object") continue;
    const message = (value as Partial<AndroidLiveUpdateMessage>).hackosLiveUpdate;
    if (
      message &&
      (message.event === "start" || message.event === "update" || message.event === "end") &&
      (Object.values(LIVE_ACTIVITY_KINDS) as unknown[]).includes(message.kind) &&
      typeof message.subject === "string" &&
      (message.event === "end" || isProps(message.props))
    ) {
      return message;
    }
  }
  return null;
}

/**
 * `hackos://scan?activity=<id>` (the staff Live Activity's tap target and its
 * Scan action) opens the activity scanner already bound to that activity, so
 * the camera starts on the right activity without a chooser (R008). Returns
 * null for every other path, which Expo Router then resolves normally —
 * `hackos://queue` lands on the participant queue tab.
 */
export function liveActivityRedirectPath(path: string): string | null {
  // Parsed by hand: React Native's URL polyfill does not implement searchParams.
  const match = /^(?:hackos:)?\/*scan\/?\?(.*)$/i.exec(path.trim());
  if (!match) return null;
  for (const pair of (match[1] ?? "").split("#")[0]!.split("&")) {
    const [name, value] = pair.split("=");
    if (name === "activity" && value && /^\d+$/.test(value) && Number(value) > 0) {
      return `/activities/${Number(value)}`;
    }
  }
  return null;
}
