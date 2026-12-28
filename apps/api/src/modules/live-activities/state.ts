import { createHash } from "node:crypto";
import { MEAL_ACTIVITY_KINDS } from "@hackos/shared/activity-kinds";
import {
  type ActivityLiveProps,
  activityLiveLabels,
  countdownFlags,
  LIVE_ACTIVITY_PROPS_VERSION,
  type LiveActivityProps,
  type QueueLiveProps,
  queueLiveLabels,
} from "@hackos/shared/live-activities";
import type { Language } from "@hackos/shared/locale";
import { resolveLocation, resolveRoom } from "@hackos/shared/localized-text";
import type { I18nText } from "@hackos/shared/questions";
import { config } from "../../config.js";
import { pool, type Queryable } from "../../db/pool.js";
import type { ParticipantQueueStatus } from "../queue/reads.js";
import { readLeadMinutes } from "./settings.js";

/**
 * #966: shared by the read endpoint and the push worker so a remote update and a local refresh
 * never disagree.
 */

/** `presenting`/`completed` are over for the participant. */
const LIVE_QUEUE_STATUSES = new Set(["waiting", "called", "in_room"]);

function queueDeepLink(): string {
  return `${config.MOBILE_APP_SCHEME}://queue`;
}

/** H25, H26 */
function activityScanDeepLink(activityId: number): string {
  return `${config.MOBILE_APP_SCHEME}://scan?activity=${activityId}`;
}

export interface JudgingWindow {
  open: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
}

/**
 * H38: unlike the pump, an unset start does not count as open: a system surface must not appear
 * before judging is scheduled.
 */
export async function readJudgingWindow(db: Queryable = pool): Promise<JudgingWindow> {
  const { rows } = await db.query<{
    schedule_start_at: Date | null;
    schedule_end_at: Date | null;
    open: boolean;
  }>(
    `SELECT schedule_start_at, schedule_end_at,
            COALESCE(schedule_start_at <= now()
                     AND (schedule_end_at IS NULL OR now() < schedule_end_at), false) AS open
       FROM queue_settings WHERE event_key = current_edition()`,
  );
  const row = rows[0];
  return {
    open: row?.open ?? false,
    startsAt: row?.schedule_start_at ?? null,
    endsAt: row?.schedule_end_at ?? null,
  };
}

function calledRank(status: ParticipantQueueStatus): number {
  // The room the team is in outranks a call elsewhere, then the earliest call.
  return status.status === "in_room" ? 0 : 1;
}

/**
 * `called_at` arrives from pg as a Date despite its type; `String(date)` would order by
 * weekday.
 */
function calledAtMs(status: ParticipantQueueStatus): number {
  if (status.calledAt == null) return Number.POSITIVE_INFINITY;
  const ms = new Date(status.calledAt as unknown as string | Date).getTime();
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
}

/** By `queueStep`, so the queue shown never switches because of the clock alone. */
function nearestQueue(live: ParticipantQueueStatus[]): ParticipantQueueStatus | undefined {
  const infinity = Number.POSITIVE_INFINITY;
  const called = live
    .filter((s) => s.status !== "waiting")
    .sort(
      (a, b) =>
        calledRank(a) - calledRank(b) || calledAtMs(a) - calledAtMs(b) || a.entryId - b.entryId,
    );
  if (called[0]) return called[0];
  return live
    .filter((s) => s.status === "waiting")
    .sort(
      (a, b) =>
        (a.queueStep ?? infinity) - (b.queueStep ?? infinity) ||
        (a.position ?? infinity) - (b.position ?? infinity) ||
        a.entryId - b.entryId,
    )[0];
}

/** H38, H29. `queueStep` stands for the estimate when deciding whether anything changed. */
export function selectQueueLiveProps(
  statuses: ParticipantQueueStatus[],
  language: Language,
  now: Date,
): { props: QueueLiveProps; queueStep: number | null } | null {
  const live = statuses.filter((s) => LIVE_QUEUE_STATUSES.has(s.status));
  if (live.length === 0) return null;

  const nearest = nearestQueue(live);
  if (!nearest) return null;

  const phase = nearest.status as QueueLiveProps["phase"];
  const isCalled = phase !== "waiting";
  const otherQueues = live.length - 1;
  const calledMs = calledAtMs(nearest);
  const props: QueueLiveProps = {
    v: LIVE_ACTIVITY_PROPS_VERSION,
    kind: "queue",
    phase,
    entryId: nearest.entryId,
    challengeTitle: nearest.challengeTitle,
    ...(isCalled ? calledFields(nearest, calledMs, language) : waitingFields(nearest)),
    calledAhead: nearest.status === "called" ? nearest.calledAhead : null,
    otherQueues,
    url: queueDeepLink(),
    labels: queueLiveLabels(language, {
      phase,
      position: nearest.position,
      otherQueues,
      letIn: nearest.letIn,
    }),
    updatedAt: now.toISOString(),
  };
  return { props, queueStep: isCalled ? null : nearest.queueStep };
}

function calledFields(nearest: ParticipantQueueStatus, calledMs: number, language: Language) {
  const room = nearest.room && resolveRoom(nearest.room, language);
  return {
    position: null,
    etaMinutes: null,
    roomName: room?.name ?? null,
    roomLocation: room?.location ?? null,
    calledAt: Number.isFinite(calledMs) ? new Date(calledMs).toISOString() : null,
    queueTotal: null,
  };
}

function waitingFields(nearest: ParticipantQueueStatus) {
  return {
    position: nearest.position,
    etaMinutes: nearest.etaMinutes,
    roomName: null,
    roomLocation: null,
    calledAt: null,
    queueTotal: nearest.queueTotal,
  };
}

export interface LiveScannableActivity {
  id: number;
  scheduleId: number;
  name: string;
  nameI18n: Record<string, string>;
  category: string;
  location: string | null;
  locationI18n: I18nText | null;
  startsAt: Date;
  endsAt: Date;
}

/** H25, H26: same scannability rule as the scanner list (logistics/stats.ts). */
export async function loadLiveScannableActivities(
  db: Queryable = pool,
  leadMinutes?: number,
): Promise<LiveScannableActivity[]> {
  const lead = leadMinutes ?? (await readLeadMinutes(db));
  const { rows } = await db.query<{
    id: number;
    schedule_id: number;
    name: string;
    name_i18n: Record<string, string> | null;
    category: string;
    location: string | null;
    location_i18n: I18nText | null;
    starts_at: Date;
    ends_at: Date;
  }>(
    `SELECT a.id, a.schedule_id, a.name, a.name_i18n, a.category, s.location, s.location_i18n, s.starts_at, s.ends_at
       FROM activities a
       JOIN schedule s ON s.id = a.schedule_id
      WHERE (a.category = ANY($1::text[]) OR a.requires_scan = true)
        AND a.event_key = current_edition()
        AND s.starts_at <= now() + make_interval(mins => $2)
        AND now() < s.ends_at
      ORDER BY s.starts_at ASC, a.id ASC`,
    [[...MEAL_ACTIVITY_KINDS], lead],
  );
  return rows.map((r) => ({
    id: r.id,
    scheduleId: r.schedule_id,
    name: r.name,
    nameI18n: r.name_i18n ?? {},
    category: r.category,
    location: r.location,
    locationI18n: r.location_i18n,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
  }));
}

/** H54: synthetic and real operators only count their own side. */
export async function loadScannedCounts(
  activityIds: number[],
  db: Queryable = pool,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (activityIds.length === 0) return counts;
  const { rows } = await db.query<{ activity_id: number; is_test_account: boolean; n: number }>(
    `SELECT al.activity_id, u.is_test_account, count(DISTINCT u.id)::int AS n
       FROM activity_logs al
       JOIN activities a ON a.id = al.activity_id AND a.event_key = current_edition()
       JOIN users u ON u.id = al.user_id
      WHERE al.activity_id = ANY($1::int[])
        AND u.account_state = 'active'
      GROUP BY al.activity_id, u.is_test_account`,
    [activityIds],
  );
  for (const row of rows) counts.set(scannedKey(row.activity_id, row.is_test_account), row.n);
  return counts;
}

export function scannedKey(activityId: number, testAccount: boolean): string {
  return `${activityId}:${testAccount ? 1 : 0}`;
}

export function buildActivityLiveProps(
  activity: LiveScannableActivity,
  scanned: number,
  accredited: number | null,
  language: Language,
  timeZone: string,
  now: Date,
): ActivityLiveProps {
  const link = activityScanDeepLink(activity.id);
  const live = now >= activity.startsAt;
  const instants = {
    startsAt: activity.startsAt.toISOString(),
    endsAt: activity.endsAt.toISOString(),
  };
  // H24/H25: only while live; an unused count would only cost pushes.
  const denominator = live ? accredited : null;
  return {
    v: LIVE_ACTIVITY_PROPS_VERSION,
    kind: "activity",
    phase: live ? "live" : "upcoming",
    activityId: activity.id,
    // Same fallback chain as the scanner list.
    name: activity.nameI18n[language] || activity.nameI18n.en || activity.name,
    category: activity.category,
    location: resolveLocation(activity, language),
    ...instants,
    scanned,
    accredited: denominator,
    scanUrl: link,
    url: link,
    labels: activityLiveLabels(
      language,
      { startsAt: instants.startsAt, accredited: denominator },
      timeZone,
    ),
    ...countdownFlags(live ? activity.endsAt : activity.startsAt, now),
    updatedAt: now.toISOString(),
  };
}

/**
 * Only visible changes are pushed, so `updatedAt` is left out. The queue estimate falls every
 * minute: `queueStep`, which moves only when the queue does, takes its place.
 */
export function liveStateHash(props: LiveActivityProps, queueStep: number | null = null): string {
  const { updatedAt: _ignored, ...rest } = props;
  const stable = rest.kind === "queue" ? { ...rest, etaMinutes: queueStep } : rest;
  return createHash("sha256").update(JSON.stringify(stable)).digest("hex").slice(0, 32);
}
