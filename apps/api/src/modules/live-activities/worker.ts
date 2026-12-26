import {
  type AndroidLiveUpdateMessage,
  COUNTDOWN_FLAG_KEYS,
  LIVE_ACTIVITY_OPEN_ENDED_STALE_MS,
  type LiveActivityKind,
  type LiveActivityProps,
  liveActivityStaleDate,
  nextCountdownBoundary,
  relevanceForRank,
} from "@hackos/shared/live-activities";
import type { Language } from "@hackos/shared/locale";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import {
  LIVE_ACTIVITIES_BOUNDARY_JOB,
  LIVE_ACTIVITIES_KICK_JOB,
  LIVE_ACTIVITIES_QUEUE,
  requestLiveActivitySync,
  scheduleLiveActivityBoundaries,
} from "../../lib/live-activities-kick.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { normalizeLanguage } from "../notifications/templates.js";
import { type AndroidLiveUpdateTransport, expoAndroidTransport } from "./android.js";
import {
  type ApnsAlert,
  type ApnsTransport,
  createApnsTransport,
  isDeadApnsToken,
  type LiveActivityEvent,
  liveActivityApnsPayload,
} from "./apns.js";
import {
  candidatesFor,
  type KnownSession,
  type LiveActivityContext,
  loadLiveActivityContext,
  selectForDevice,
} from "./candidates.js";
import { foregroundDevices } from "./foreground.js";
import { liveStateHash } from "./state.js";

/**
 * #966: counter updates are throttled to one per 30 s per session; queue, phase, schedule and
 * countdown-format changes are not. A session-level advisory lock admits one tick across
 * replicas, and every send is preceded by an atomic row claim, so a retried tick never sends
 * twice. A failed send reverts its claim.
 */

const TICK_EVERY_MS = 20_000;
const ACTIVITY_UPDATE_THROTTLE_SECONDS = 30;
/** Unique among this codebase's advisory keys. */
const TICK_LOCK_KEY = 966_001;
/** Re-sent so a long unchanged queue wait is not grayed out by its `stale-date`. */
const OPEN_ENDED_REFRESH_MS = LIVE_ACTIVITY_OPEN_ENDED_STALE_MS / 2;
/** ActivityKit ends an activity after 8 h and removes it at most 4 h later. */
const IOS_ACTIVITY_LIFETIME_MS = 12 * 60 * 60 * 1000;
/**
 * H19: the deadline can outlast ActivityKit's 8 h, so it is replaced before the system ends it.
 */
const IOS_ACTIVITY_ROTATE_MS = (8 * 60 - 15) * 60 * 1000;

const URGENT_KINDS = new Set<LiveActivityKind>(["queue"]);
const OPEN_ENDED_KINDS = new Set<LiveActivityKind>(["queue"]);

interface DeviceRow {
  id: number;
  user_id: number;
  platform: "ios" | "android";
  push_to_start_token: string | null;
  expo_push_token: string | null;
  language: Language;
  is_test_account: boolean;
  eligible: boolean;
}

interface SessionRow {
  id: number;
  device_id: number;
  kind: LiveActivityKind;
  subject: string;
  activity_push_token: string | null;
  state_hash: string | null;
  props: LiveActivityProps | null;
  last_sent_at: Date | null;
  started_at: Date;
  ended_at: Date | null;
  end_reason: "finished" | "dismissed" | null;
  dismissed_phase: string | null;
}

interface Desired {
  kind: LiveActivityKind;
  subject: string;
  props: LiveActivityProps;
  queueStep?: number | null;
}

export interface LiveActivityTickDeps {
  /** null = APNs not configured; undefined = build the real transport. */
  apns?: ApnsTransport | null;
  android?: AndroidLiveUpdateTransport;
}

export interface LiveActivityTickSummary {
  skipped: boolean;
  started: number;
  updated: number;
  ended: number;
  failed: number;
}

type SendResult = "ok" | "gone" | "error" | "skipped";

const sessionKey = (deviceId: number, kind: string, subject: string) =>
  `${deviceId}|${kind}|${subject}`;

let warnedApnsMissing = false;

function clock(instant: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: timezone,
  }).format(new Date(instant));
}

function timeRange(props: { startsAt: string; endsAt: string }, timezone: string): string {
  return `${clock(props.startsAt, timezone)}–${clock(props.endsAt, timezone)}`;
}

/**
 * H51: iOS requires an alert on remote start. Only being called and a closing unsubmitted
 * deadline alert, without sound: queue.called already rings.
 */
function alertFor(props: LiveActivityProps, timezone: string): ApnsAlert {
  switch (props.kind) {
    case "activity":
    case "attendee_activity":
      return activityAlert(props, timezone);
    case "deadline":
      return deadlineAlert(props, timezone);
    case "accreditation":
      return {
        title: props.labels.title,
        body: `${props.labels.accredited} ${props.accredited}/${props.eligible}`,
      };
    case "queue":
      return queueAlert(props);
  }
}

function activityAlert(
  props: Extract<LiveActivityProps, { kind: "activity" | "attendee_activity" }>,
  timezone: string,
): ApnsAlert {
  const range = timeRange(props, timezone);
  return { title: props.name, body: props.location ? `${range}, ${props.location}` : range };
}

function deadlineAlert(
  props: Extract<LiveActivityProps, { kind: "deadline" }>,
  timezone: string,
): ApnsAlert {
  const closes = `${props.labels.closesIn} ${clock(props.endsAt, timezone)}`;
  if (props.phase === "submitted") {
    return { title: props.labels.title, body: `${props.labels.submitted}, ${closes}` };
  }
  const status = props.phase === "closing" ? props.labels.notSubmitted : null;
  return {
    title: props.labels.title,
    body: [status, props.projectName, closes].filter(Boolean).join(", "),
  };
}

function queueAlert(props: Extract<LiveActivityProps, { kind: "queue" }>): ApnsAlert {
  const { labels } = props;
  if (props.phase === "waiting") {
    const position = props.position != null ? `${labels.position} #${props.position}` : "";
    const eta =
      props.etaMinutes != null ? `~${Math.max(1, props.etaMinutes)} ${labels.minutes}` : "";
    return { title: props.challengeTitle, body: [position, eta].filter(Boolean).join(", ") };
  }
  const room = [props.roomName, props.roomLocation].filter(Boolean).join(" — ");
  const prefix = props.phase === "called" ? labels.goTo : labels.inRoom;
  return { title: props.challengeTitle, body: room ? `${prefix} ${room}` : prefix };
}

/** H25, H59, H19: a moved or renamed item is not throttled like a counter. */
function rescheduled(previous: LiveActivityProps | null, next: LiveActivityProps): boolean {
  if (!previous || previous.kind !== next.kind) return false;
  const before = previous as unknown as Record<string, unknown>;
  const after = next as unknown as Record<string, unknown>;
  return ["startsAt", "endsAt", "name", "location"].some((field) => before[field] !== after[field]);
}

function updateAlert(props: LiveActivityProps, previousPhase: string | null): boolean {
  if (props.kind === "queue") return props.phase === "called" && previousPhase !== "called";
  if (props.kind === "deadline") return props.phase === "closing" && previousPhase !== "closing";
  return false;
}

/** #966, H19, H25, H26, H59 */
function boundaryInstants(props: LiveActivityProps, now: Date): Date[] {
  if (props.kind !== "activity" && props.kind !== "attendee_activity" && props.kind !== "deadline")
    return [];
  const out: Date[] = [];
  // A deadline ends at `endsAt`: ticking then removes it at 0:00.
  const target =
    props.kind !== "deadline" && props.phase === "upcoming" ? props.startsAt : props.endsAt;
  const phaseAt = new Date(target);
  if (Number.isFinite(phaseAt.getTime()) && phaseAt > now) out.push(phaseAt);
  const precisionAt = nextCountdownBoundary(target, now);
  if (precisionAt !== null) out.push(new Date(precisionAt));
  return out;
}

/** Must not wait out the counter throttle. */
function precisionChanged(previous: LiveActivityProps | null, next: LiveActivityProps): boolean {
  if (!previous || previous.kind !== next.kind) return false;
  const before = previous as unknown as Record<string, unknown>;
  const after = next as unknown as Record<string, unknown>;
  return COUNTDOWN_FLAG_KEYS.some((key) => (before[key] ?? false) !== (after[key] ?? false));
}

async function loadDevices(): Promise<DeviceRow[]> {
  const { rows } = await pool.query<
    Omit<DeviceRow, "language"> & { language: string | null; user_language: string | null }
  >(
    `SELECT d.id, d.user_id, d.platform, d.push_to_start_token, d.expo_push_token,
            d.language, u.language AS user_language, u.is_test_account,
            (d.enabled AND u.account_state = 'active' AND u.anonymized_at IS NULL) AS eligible
       FROM live_activity_devices d
       JOIN users u ON u.id = d.user_id
      WHERE (d.enabled AND u.account_state = 'active' AND u.anonymized_at IS NULL)
         OR EXISTS (
           SELECT 1 FROM live_activity_sessions s WHERE s.device_id = d.id AND s.ended_at IS NULL
         )
      ORDER BY d.id`,
  );
  return rows.map((row) => ({
    ...row,
    language: normalizeLanguage(row.language ?? row.user_language),
  }));
}

async function loadSessions(deviceIds: number[]): Promise<Map<string, SessionRow>> {
  const sessions = new Map<string, SessionRow>();
  if (deviceIds.length === 0) return sessions;
  const { rows } = await pool.query<SessionRow>(
    `SELECT id, device_id, kind, subject, activity_push_token, state_hash, props, last_sent_at,
            started_at, ended_at, end_reason, dismissed_phase
       FROM live_activity_sessions WHERE device_id = ANY($1::int[])`,
    [deviceIds],
  );
  for (const row of rows) sessions.set(sessionKey(row.device_id, row.kind, row.subject), row);
  return sessions;
}

export async function runLiveActivitiesTick(
  deps: LiveActivityTickDeps = {},
): Promise<LiveActivityTickSummary> {
  const summary: LiveActivityTickSummary = {
    skipped: false,
    started: 0,
    updated: 0,
    ended: 0,
    failed: 0,
  };
  const lockClient = await pool.connect();
  let locked = false;
  let discardReason: Error | undefined;
  try {
    const { rows } = await lockClient.query<{ locked: boolean }>(
      `SELECT pg_try_advisory_lock($1) AS locked`,
      [TICK_LOCK_KEY],
    );
    locked = rows[0]?.locked === true;
    if (!locked) return { ...summary, skipped: true };
    await tick(deps, summary);
    return summary;
  } finally {
    if (locked) {
      try {
        await lockClient.query(`SELECT pg_advisory_unlock($1)`, [TICK_LOCK_KEY]);
      } catch (err) {
        // Postgres frees the lock with its session, so discarding the connection unlocks it.
        discardReason = err as Error;
      }
    }
    lockClient.release(discardReason);
  }
}

function pushStartToken(device: DeviceRow): string | null {
  return device.platform === "ios" ? device.push_to_start_token : device.expo_push_token;
}

function apnsTransportForTick(
  configured: LiveActivityTickDeps["apns"],
  devices: DeviceRow[],
): ApnsTransport | null {
  const transport = configured === undefined ? createApnsTransport() : configured;
  if (!transport && !warnedApnsMissing && devices.some((device) => device.platform === "ios")) {
    warnedApnsMissing = true;
    console.warn("live-activities: APNs is not configured; skipping iOS Live Activity pushes");
  }
  return transport;
}

async function tick(deps: LiveActivityTickDeps, summary: LiveActivityTickSummary): Promise<void> {
  const now = new Date();
  const devices = await loadDevices();
  if (devices.length === 0) return;
  const sessions = await loadSessions(devices.map((d) => d.id));
  const hasOpenSession = new Set(
    [...sessions.values()].filter((s) => s.ended_at === null).map((s) => s.device_id),
  );

  // Skip devices with neither a start path nor an open activity.
  const actionable = devices.filter(
    (d) => d.eligible && (hasOpenSession.has(d.id) || pushStartToken(d) !== null),
  );
  const userIds = [...new Set(actionable.map((d) => d.user_id))];
  const ctx = await loadLiveActivityContext(userIds, now);

  let timezone = "UTC";
  if (userIds.length > 0) {
    const { rows } = await pool.query<{ timezone: string | null }>(
      `SELECT timezone FROM event_config WHERE id = 1`,
    );
    timezone = rows[0]?.timezone || "UTC";
  }

  const apns = apnsTransportForTick(deps.apns, devices);
  const android = deps.android ?? expoAndroidTransport;
  const foreground = await foregroundDevices(
    actionable.filter((d) => d.platform === "ios").map((d) => d.id),
  );
  const sendCtx: SendContext = { apns, android, now, timezone, summary, foreground };

  const boundaries = new Map<number, Date>();
  try {
    const actionableIds = new Set(actionable.map((d) => d.id));
    for (const device of devices) {
      const desired = actionableIds.has(device.id)
        ? await desiredForDevice(device, sessions, ctx)
        : null;
      for (const boundary of await reconcileDeviceSessions(sendCtx, device, sessions, desired)) {
        boundaries.set(boundary.getTime(), boundary);
      }
    }
  } finally {
    apns?.close();
  }
  await scheduleLiveActivityBoundaries([...boundaries.values()]);
}

async function desiredForDevice(
  device: DeviceRow,
  sessions: Map<string, SessionRow>,
  context: LiveActivityContext,
): Promise<Desired[]> {
  const candidates = await candidatesFor(device.user_id, device.language, context);
  const { shown, suppressed } = selectForDevice(
    candidates,
    (candidate): KnownSession | undefined => {
      const session = sessions.get(sessionKey(device.id, candidate.kind, candidate.subject));
      if (!session) return undefined;
      return {
        open: session.ended_at === null,
        dismissed: session.end_reason === "dismissed",
        dismissedPhase: session.dismissed_phase,
      };
    },
    context.maxConcurrent,
  );
  // H38: still-relevant dismissals must reach reconciliation so only a new phase restarts them.
  return [...shown, ...suppressed];
}

async function reconcileDeviceSessions(
  ctx: SendContext,
  device: DeviceRow,
  sessions: Map<string, SessionRow>,
  desired: Desired[] | null,
): Promise<Date[]> {
  const boundaries: Date[] = [];
  const desiredKeys = new Set<string>();
  for (const want of desired ?? []) {
    boundaries.push(...boundaryInstants(want.props, ctx.now));
    const key = sessionKey(device.id, want.kind, want.subject);
    desiredKeys.add(key);
    await reconcileDesiredSession(ctx, device, want, sessions.get(key));
  }
  for (const [key, session] of sessions) {
    if (session.device_id !== device.id || desiredKeys.has(key)) continue;
    await retireSession(ctx, device, session, desired !== null);
  }
  return boundaries;
}

async function reconcileDesiredSession(
  ctx: SendContext,
  device: DeviceRow,
  desired: Desired,
  session: SessionRow | undefined,
): Promise<void> {
  if (!session || session.end_reason === "finished") {
    await startSession(ctx, device, desired, session);
  } else if (session.ended_at === null) {
    if (dueForRotation(ctx, device, session)) {
      await rotateSession(ctx, device, session, desired);
    } else {
      await updateSession(ctx, device, session, desired);
    }
  } else if (session.dismissed_phase === null) {
    // H38: a dismissal can precede the first state sent to the device.
    await pool.query(
      `UPDATE live_activity_sessions SET dismissed_phase = $2
        WHERE id = $1 AND end_reason = 'dismissed' AND dismissed_phase IS NULL`,
      [session.id, desired.props.phase],
    );
  } else if (session.dismissed_phase !== desired.props.phase) {
    await startSession(ctx, device, desired, session);
  }
}

async function retireSession(
  ctx: SendContext,
  device: DeviceRow,
  session: SessionRow,
  actionable: boolean,
): Promise<void> {
  if (session.ended_at === null) {
    await endSession(ctx, device, session);
  } else if (session.end_reason === "dismissed" && actionable) {
    // H38: once the subject ends, its dismissal no longer applies to a later run.
    await pool.query(
      `UPDATE live_activity_sessions SET end_reason = 'finished', dismissed_phase = NULL
        WHERE id = $1 AND end_reason = 'dismissed' AND ended_at < $2`,
      [session.id, ctx.now],
    );
  }
}

interface SendContext {
  apns: ApnsTransport | null;
  android: AndroidLiveUpdateTransport;
  now: Date;
  timezone: string;
  summary: LiveActivityTickSummary;
  /** Their app is starting activities itself (foreground.ts). */
  foreground: Set<number>;
}

interface SendInput {
  event: LiveActivityEvent;
  kind: LiveActivityKind;
  subject: string;
  props: LiveActivityProps | null;
  token: string | null;
  alert?: ApnsAlert;
  priority: 5 | 10;
  /** A rotation. */
  dismissNow?: boolean;
}

async function send(ctx: SendContext, device: DeviceRow, input: SendInput): Promise<SendResult> {
  try {
    return device.platform === "android"
      ? await sendAndroid(ctx, input)
      : await sendApns(ctx, input);
  } catch (err) {
    console.warn("live-activities: push failed", {
      event: input.event,
      kind: input.kind,
      platform: device.platform,
      error: err instanceof Error ? err.message : String(err),
    });
    return "error";
  }
}

async function sendAndroid(ctx: SendContext, input: SendInput): Promise<SendResult> {
  if (!input.token) return "skipped";
  const message: AndroidLiveUpdateMessage = {
    hackosLiveUpdate: {
      event: input.event,
      kind: input.kind,
      subject: input.subject,
      ...(input.event !== "end" && input.props
        ? { props: input.props, rank: input.props.rank ?? 0 }
        : {}),
    },
  };
  return ctx.android.send(input.token, message);
}

async function sendApns(ctx: SendContext, input: SendInput): Promise<SendResult> {
  const { props } = input;
  if (!ctx.apns || !input.token || !props) return "skipped";
  const response = await ctx.apns.send({
    token: input.token,
    priority: input.priority,
    payload: liveActivityApnsPayload({
      event: input.event,
      kind: input.kind,
      props,
      now: ctx.now,
      alert: input.alert,
      staleDate: input.event === "end" ? undefined : liveActivityStaleDate(props, ctx.now),
      relevanceScore: relevanceForRank(props.rank),
      dismissalDate: input.dismissNow ? ctx.now : undefined,
    }),
  });
  if (response.status === 200) return "ok";
  if (isDeadApnsToken(response)) return "gone";
  console.warn("live-activities: APNs rejected a push", {
    event: input.event,
    kind: input.kind,
    status: response.status,
    reason: response.reason ?? null,
  });
  return "error";
}

async function forgetDeviceToken(device: DeviceRow): Promise<void> {
  if (device.platform === "ios") {
    await pool.query(
      `UPDATE live_activity_devices SET push_to_start_token = NULL
        WHERE id = $1 AND push_to_start_token = $2`,
      [device.id, device.push_to_start_token],
    );
  } else {
    await pool.query(
      `UPDATE live_activity_devices SET expo_push_token = NULL
        WHERE id = $1 AND expo_push_token = $2`,
      [device.id, device.expo_push_token],
    );
  }
}

/** Only the winner of this claim may send the start. */
async function claimStart(
  device: DeviceRow,
  want: Desired,
  hash: string,
): Promise<{ id: number; inserted: boolean } | undefined> {
  const { rows } = await pool.query<{ id: number; inserted: boolean }>(
    `INSERT INTO live_activity_sessions
       (device_id, kind, subject, state_hash, props, last_sent_at, started_at)
     VALUES ($1, $2, $3, $4, $5, now(), now())
     ON CONFLICT (device_id, kind, subject) DO UPDATE
       SET ended_at = NULL, end_reason = NULL, dismissed_phase = NULL,
           activity_push_token = NULL,
           state_hash = EXCLUDED.state_hash, props = EXCLUDED.props,
           last_sent_at = now(), started_at = now()
       WHERE live_activity_sessions.end_reason = 'finished'
          OR (live_activity_sessions.end_reason = 'dismissed'
              AND live_activity_sessions.dismissed_phase IS NOT NULL
              AND live_activity_sessions.dismissed_phase <> $6)
     RETURNING id, (xmax = 0) AS inserted`,
    [device.id, want.kind, want.subject, hash, JSON.stringify(want.props), want.props.phase],
  );
  return rows[0];
}

async function startSession(
  ctx: SendContext,
  device: DeviceRow,
  want: Desired,
  previous: SessionRow | undefined,
): Promise<void> {
  const token = pushStartToken(device);
  if (!token || (device.platform === "ios" && !ctx.apns)) return;
  if (ctx.foreground.has(device.id)) return;
  const hash = liveStateHash(want.props, want.queueStep);
  const claim = await claimStart(device, want, hash);
  if (!claim) return;

  const result = await send(ctx, device, {
    event: "start",
    kind: want.kind,
    subject: want.subject,
    props: want.props,
    token,
    alert: alertFor(want.props, ctx.timezone),
    priority: 10,
  });
  if (result === "ok") {
    ctx.summary.started += 1;
    return;
  }
  await releaseStartClaim(claim.id, hash, claim.inserted ? undefined : previous);
  if (result === "gone") await forgetDeviceToken(device);
  else ctx.summary.failed += 1;
}

/**
 * A restart goes back to the ended row it claimed, so a dismissal keeps its phase; a session
 * the app registered meanwhile is left alone.
 */
async function releaseStartClaim(
  sessionId: number,
  hash: string,
  restoreTo: SessionRow | undefined,
): Promise<void> {
  if (!restoreTo) {
    await pool.query(
      `DELETE FROM live_activity_sessions
        WHERE id = $1 AND state_hash = $2 AND activity_push_token IS NULL AND ended_at IS NULL`,
      [sessionId, hash],
    );
    return;
  }
  await pool.query(
    `UPDATE live_activity_sessions
        SET ended_at = COALESCE($3::timestamptz, now()), end_reason = $4, dismissed_phase = $5,
            state_hash = $6, props = $7, last_sent_at = $8
      WHERE id = $1 AND state_hash = $2 AND activity_push_token IS NULL AND ended_at IS NULL`,
    [
      sessionId,
      hash,
      restoreTo.ended_at,
      restoreTo.end_reason ?? "finished",
      restoreTo.dismissed_phase,
      restoreTo.state_hash,
      restoreTo.props ? JSON.stringify(restoreTo.props) : null,
      restoreTo.last_sent_at,
    ],
  );
}

function openEndedRefreshDue(
  ctx: SendContext,
  session: SessionRow,
  kind: LiveActivityKind,
): boolean {
  return (
    OPEN_ENDED_KINDS.has(kind) &&
    session.last_sent_at !== null &&
    ctx.now.getTime() - new Date(session.last_sent_at).getTime() >= OPEN_ENDED_REFRESH_MS
  );
}

async function claimUpdate(
  session: SessionRow,
  want: Desired,
  hash: string,
  urgent: boolean,
): Promise<boolean> {
  const { rows } = await pool.query<{ id: number }>(
    `UPDATE live_activity_sessions
        SET state_hash = $2, props = $3, last_sent_at = now()
      WHERE id = $1 AND ended_at IS NULL
        AND state_hash IS NOT DISTINCT FROM $4
        AND ($5::boolean OR last_sent_at IS NULL
             OR last_sent_at <= now() - make_interval(secs => $6))
        -- A same-state refresh is claimed only while it is still due.
        AND (NOT $7::boolean OR last_sent_at <= now() - make_interval(secs => $8))
      RETURNING id`,
    [
      session.id,
      hash,
      JSON.stringify(want.props),
      session.state_hash,
      urgent,
      ACTIVITY_UPDATE_THROTTLE_SECONDS,
      session.state_hash === hash,
      OPEN_ENDED_REFRESH_MS / 1000,
    ],
  );
  return rows.length > 0;
}

async function restoreUpdateClaim(session: SessionRow, hash: string): Promise<void> {
  await pool.query(
    `UPDATE live_activity_sessions SET state_hash = $3, props = $4, last_sent_at = $5
      WHERE id = $1 AND state_hash = $2`,
    [
      session.id,
      hash,
      session.state_hash,
      session.props ? JSON.stringify(session.props) : null,
      session.last_sent_at,
    ],
  );
}

function updateToken(ctx: SendContext, device: DeviceRow, session: SessionRow): string | null {
  if (device.platform !== "ios") return device.expo_push_token;
  // iOS can't be updated until the app reports the activity's token.
  return ctx.apns ? session.activity_push_token : null;
}

function updateDelivery(session: SessionRow, want: Desired) {
  const previousPhase = session.props?.phase ?? null;
  const phaseChanged = previousPhase !== want.props.phase;
  const moved = rescheduled(session.props, want.props);
  const urgent =
    URGENT_KINDS.has(want.kind) ||
    phaseChanged ||
    moved ||
    precisionChanged(session.props, want.props);
  const alerting = updateAlert(want.props, previousPhase);
  const priority: 5 | 10 = alerting || phaseChanged || moved ? 10 : 5;
  return { urgent, alerting, priority };
}

async function settleUpdate(
  ctx: SendContext,
  device: DeviceRow,
  session: SessionRow,
  hash: string,
  result: SendResult,
): Promise<void> {
  if (result === "ok") {
    ctx.summary.updated += 1;
    return;
  }
  if (result === "gone") {
    await markGone(device, session);
    return;
  }
  if (result === "error") ctx.summary.failed += 1;
  await restoreUpdateClaim(session, hash);
}

async function updateSession(
  ctx: SendContext,
  device: DeviceRow,
  session: SessionRow,
  want: Desired,
): Promise<void> {
  const hash = liveStateHash(want.props, want.queueStep);
  if (session.state_hash === hash && !openEndedRefreshDue(ctx, session, want.kind)) return;
  const token = updateToken(ctx, device, session);
  if (!token) return;

  const { urgent, alerting, priority } = updateDelivery(session, want);
  if (!(await claimUpdate(session, want, hash, urgent))) return;

  const result = await send(ctx, device, {
    event: "update",
    kind: want.kind,
    subject: want.subject,
    props: want.props,
    token,
    alert: alerting ? alertFor(want.props, ctx.timezone) : undefined,
    priority,
  });
  await settleUpdate(ctx, device, session, hash, result);
}

/**
 * A dead token means the user removed it. `session` predates this tick's claim on purpose:
 * recording the newly claimed phase would suppress the change that should bring the activity
 * back.
 */
async function markGone(device: DeviceRow, session: SessionRow): Promise<void> {
  if (device.platform === "android") {
    await forgetDeviceToken(device);
    return;
  }
  await pool.query(
    `UPDATE live_activity_sessions
        SET activity_push_token = NULL, ended_at = COALESCE(ended_at, now()),
            end_reason = 'dismissed', dismissed_phase = COALESCE($2, dismissed_phase),
            state_hash = $3, props = $4
      WHERE id = $1 AND activity_push_token IS NOT DISTINCT FROM $5`,
    [
      session.id,
      session.props?.phase ?? null,
      session.state_hash,
      session.props ? JSON.stringify(session.props) : null,
      session.activity_push_token,
    ],
  );
}

function dueForRotation(ctx: SendContext, device: DeviceRow, session: SessionRow): boolean {
  return (
    device.platform === "ios" &&
    ctx.apns !== null &&
    session.activity_push_token !== null &&
    device.push_to_start_token !== null &&
    !ctx.foreground.has(device.id) &&
    ctx.now.getTime() - new Date(session.started_at).getTime() >= IOS_ACTIVITY_ROTATE_MS
  );
}

/**
 * A failed end retries next tick; a dead token means the user removed it, so it is not
 * restarted.
 */
async function rotateSession(
  ctx: SendContext,
  device: DeviceRow,
  session: SessionRow,
  want: Desired,
): Promise<void> {
  if (!(await endSession(ctx, device, session, { dismissNow: true }))) return;
  await startSession(ctx, device, want, {
    ...session,
    activity_push_token: null,
    ended_at: ctx.now,
    end_reason: "finished",
    dismissed_phase: null,
  });
}

function iosEndMustWait(ctx: SendContext, session: SessionRow): boolean {
  // Keep it open rather than record an end that never happened.
  if (!ctx.apns && session.activity_push_token) return true;
  // Without the per-activity token only the app's later report can end it, so keep the session
  // open (and avoid a second push-to-start) until ActivityKit's lifetime passes.
  return (
    !session.activity_push_token &&
    ctx.now.getTime() - new Date(session.started_at).getTime() < IOS_ACTIVITY_LIFETIME_MS
  );
}

async function endSession(
  ctx: SendContext,
  device: DeviceRow,
  session: SessionRow,
  options: { dismissNow?: boolean } = {},
): Promise<boolean> {
  if (device.platform === "ios" && iosEndMustWait(ctx, session)) return false;
  const { rows } = await pool.query<{ id: number }>(
    `UPDATE live_activity_sessions SET ended_at = now(), end_reason = 'finished'
      WHERE id = $1 AND ended_at IS NULL
      RETURNING id`,
    [session.id],
  );
  if (rows.length === 0) return false;
  const token = device.platform === "ios" ? session.activity_push_token : device.expo_push_token;
  const finalProps = session.props
    ? ({ ...session.props, updatedAt: ctx.now.toISOString() } as LiveActivityProps)
    : null;
  const result = await send(ctx, device, {
    event: "end",
    kind: session.kind,
    subject: session.subject,
    props: finalProps,
    token,
    priority: 10,
    dismissNow: options.dismissNow,
  });
  if (result === "ok" || result === "skipped") {
    ctx.summary.ended += 1;
    return true;
  }
  if (result === "gone") {
    await markGone(device, session);
    ctx.summary.ended += 1;
    return false;
  }
  ctx.summary.failed += 1;
  await pool.query(
    `UPDATE live_activity_sessions SET ended_at = NULL, end_reason = NULL
      WHERE id = $1 AND end_reason = 'finished'`,
    [session.id],
  );
  return false;
}

export async function handleLiveActivitiesJob(jobName: string): Promise<void> {
  const summary = await runLiveActivitiesTick();
  // Another replica may have read state before this job's change: retry shortly.
  if (
    summary.skipped &&
    (jobName === LIVE_ACTIVITIES_KICK_JOB || jobName === LIVE_ACTIVITIES_BOUNDARY_JOB)
  ) {
    await requestLiveActivitySync();
  }
}

registerWorker(LIVE_ACTIVITIES_QUEUE, (job) => handleLiveActivitiesJob(job.name));

export async function scheduleLiveActivitiesWorker(): Promise<void> {
  if (config.isTest) return;
  await getQueue(LIVE_ACTIVITIES_QUEUE).add(
    LIVE_ACTIVITIES_QUEUE,
    {},
    {
      repeat: { every: TICK_EVERY_MS },
      jobId: LIVE_ACTIVITIES_QUEUE,
      removeOnComplete: true,
      removeOnFail: true,
    },
  );
}
