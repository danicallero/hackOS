import {
  type AccreditationLiveProps,
  type AttendeeActivityLiveProps,
  accreditationLiveLabels,
  attendeeActivityLiveLabels,
  countdownFlags,
  DEADLINE_CLOSING_MINUTES_DEFAULT,
  type DeadlineLiveProps,
  deadlineLiveLabels,
  LIVE_ACTIVITY_PROPS_VERSION,
} from "@hackos/shared/live-activities";
import type { Language } from "@hackos/shared/locale";
import { resolveLocation } from "@hackos/shared/localized-text";
import type { I18nText } from "@hackos/shared/questions";
import { config } from "../../config.js";
import { pool, type Queryable } from "../../db/pool.js";
import { scannerSubjectScope } from "../../lib/fixture-subject-scope.js";
import { readLeadMinutes, readLiveActivityTimings } from "./settings.js";

/** #966: builders are pure so the read endpoint and the worker render identical props. */

const iso = (date: Date | null): string | null => (date ? date.toISOString() : null);

// H59

export interface LiveAttendeeItem {
  id: number;
  title: string;
  titleI18n: Record<string, string>;
  category: string;
  location: string | null;
  locationI18n: I18nText | null;
  audiences: string[];
  startsAt: Date;
  endsAt: Date;
}

/** H59: same visibility rule as `listScheduleForAudiences`. */
export async function loadLiveAttendeeItems(
  db: Queryable = pool,
  leadMinutes?: number,
): Promise<LiveAttendeeItem[]> {
  const lead = leadMinutes ?? (await readLeadMinutes(db));
  const { rows } = await db.query<{
    id: number;
    title: string;
    title_i18n: Record<string, string> | null;
    type: string | null;
    location: string | null;
    location_i18n: I18nText | null;
    audiences: string[];
    starts_at: Date;
    ends_at: Date;
  }>(
    `SELECT id, title, title_i18n, type, location, location_i18n, audiences, starts_at, ends_at
       FROM schedule
      WHERE live_activity_audience
        AND event_key = current_edition()
        AND visibility = 'shown'
        AND (publish_at IS NULL OR publish_at <= now())
        AND starts_at <= now() + make_interval(mins => $1)
        AND now() < ends_at
      ORDER BY starts_at ASC, id ASC`,
    [lead],
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    titleI18n: r.title_i18n ?? {},
    category: r.type ?? "general",
    location: r.location,
    locationI18n: r.location_i18n,
    audiences: r.audiences,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
  }));
}

function scheduleDeepLink(scheduleId: number): string {
  return `${config.MOBILE_APP_SCHEME}://schedule/${scheduleId}`;
}

export function buildAttendeeActivityLiveProps(
  item: LiveAttendeeItem,
  language: Language,
  timeZone: string,
  now: Date,
): AttendeeActivityLiveProps {
  const startsAt = item.startsAt.toISOString();
  return {
    v: LIVE_ACTIVITY_PROPS_VERSION,
    kind: "attendee_activity",
    phase: now < item.startsAt ? "upcoming" : "live",
    scheduleId: item.id,
    name: item.titleI18n[language] || item.titleI18n.en || item.title,
    category: item.category,
    location: resolveLocation(item, language),
    startsAt,
    endsAt: item.endsAt.toISOString(),
    url: scheduleDeepLink(item.id),
    labels: attendeeActivityLiveLabels(language, startsAt, timeZone),
    ...countdownFlags(now < item.startsAt ? item.startsAt : item.endsAt, now),
    updatedAt: now.toISOString(),
  };
}

// H19, H20

export interface DeadlineWindow {
  startsAt: Date | null;
  endsAt: Date;
}

/**
 * H19, H60: same close instant as the project phase policy. The activity runs for the whole
 * hacking period; the configured lead applies only without a start.
 */
export async function readDeadlineWindow(
  db: Queryable = pool,
  leadMinutes?: number,
): Promise<DeadlineWindow | null> {
  const lead = leadMinutes ?? (await readLiveActivityTimings(db)).deadlineLead;
  const { rows } = await db.query<{ starts_at: Date | null; ends_at: Date }>(
    `SELECT hacking_starts_at AS starts_at,
            COALESCE(project_submissions_close_at, hacking_ends_at) AS ends_at
       FROM editions
      WHERE event_key = current_edition() AND COALESCE(project_submissions_close_at, hacking_ends_at) IS NOT NULL
        AND now() < COALESCE(project_submissions_close_at, hacking_ends_at)
        AND COALESCE(
              hacking_starts_at,
              COALESCE(project_submissions_close_at, hacking_ends_at) - make_interval(mins => $1)
            ) <= now()`,
    [lead],
  );
  const row = rows[0];
  return row ? { startsAt: row.starts_at, endsAt: row.ends_at } : null;
}

export interface SubmissionFact {
  submission: "submitted" | "draft" | null;
  projectName: string | null;
}

/** H54: null when the user has no project: unknown, never "not submitted". */
export async function loadSubmissionFacts(
  userIds: number[],
  db: Queryable = pool,
): Promise<Map<number, SubmissionFact>> {
  const result = new Map<number, SubmissionFact>();
  if (userIds.length === 0) return result;
  const { rows } = await db.query<{ user_id: number; name: string; status: string }>(
    `SELECT s.user_id, r.name, r.submission_status AS status
       FROM submissions s
       JOIN repos r ON r.id = s.repo_id
       JOIN users u ON u.id = s.user_id AND u.is_test_account = r.is_test_account
      WHERE s.user_id = ANY($1::int[]) AND s.status = 'active'
        AND r.event_key = current_edition()
      ORDER BY 1, 2`,
    [userIds],
  );
  const byUser = new Map<number, { name: string; status: string }[]>();
  for (const row of rows) {
    const list = byUser.get(row.user_id) ?? [];
    list.push({ name: row.name, status: row.status });
    byUser.set(row.user_id, list);
  }
  for (const [userId, projects] of byUser) {
    const open = projects.find((p) => p.status !== "submitted");
    result.set(userId, {
      submission: open ? "draft" : "submitted",
      projectName: (open ?? projects[0])?.name ?? null,
    });
  }
  return result;
}

function projectDeepLink(): string {
  return `${config.MOBILE_APP_SCHEME}://project`;
}

export function buildDeadlineLiveProps(
  window: DeadlineWindow,
  fact: SubmissionFact | undefined,
  language: Language,
  now: Date,
  closingMinutes: number = DEADLINE_CLOSING_MINUTES_DEFAULT,
): DeadlineLiveProps {
  const submission = fact?.submission ?? null;
  const closing = window.endsAt.getTime() - now.getTime() <= closingMinutes * 60_000;
  return {
    v: LIVE_ACTIVITY_PROPS_VERSION,
    kind: "deadline",
    phase:
      submission === "submitted"
        ? "submitted"
        : closing && submission === "draft"
          ? "closing"
          : "open",
    startsAt: iso(window.startsAt),
    endsAt: window.endsAt.toISOString(),
    submission,
    projectName: fact?.projectName ?? null,
    url: projectDeepLink(),
    labels: deadlineLiveLabels(language),
    ...countdownFlags(window.endsAt, now),
    updatedAt: now.toISOString(),
  };
}

// H22, H24, H27

const ACCREDITATION_RECENT_MINUTES = 10;

/**
 * H22: the settings have no check-in window, so it is derived around the arrival rush; late
 * arrivals are still scanned in the app.
 */
export async function readAccreditationWindow(
  db: Queryable = pool,
  leadMinutes?: number,
  tailMinutes?: number,
): Promise<{ endsAt: Date } | null> {
  const timings = await readLiveActivityTimings(db);
  const lead = leadMinutes ?? timings.accreditationLead;
  const tail = tailMinutes ?? timings.accreditationTail;
  const { rows } = await db.query<{ ends_at: Date }>(
    `SELECT ends_at FROM (
       SELECT COALESCE(event_starts_at, hacking_starts_at) - make_interval(mins => $1) AS starts_at,
              COALESCE(hacking_starts_at, event_starts_at) + make_interval(mins => $2) AS ends_at
         FROM edition_settings WHERE event_key = current_edition()
     ) w
     WHERE starts_at <= now() AND now() < ends_at`,
    [lead, tail],
  );
  return rows[0] ? { endsAt: rows[0].ends_at } : null;
}

export interface AccreditationCounts {
  eligible: number;
  accredited: number;
  recentArrivals: number;
}

/** H24/H25, H54: same totals and population as the scanner home tile and people finder. */
export async function loadAccreditationCounts(
  db: Queryable = pool,
): Promise<Map<boolean, AccreditationCounts>> {
  const result = new Map<boolean, AccreditationCounts>();
  for (const fixtureOnly of [false, true]) {
    const { rows } = await db.query<{ eligible: number; accredited: number; recent: number }>(
      `SELECT count(*) FILTER (WHERE EXISTS (SELECT 1 FROM user_event_access uea WHERE uea.user_id = u.id))::int AS eligible,
              count(*) FILTER (WHERE u.badge_event_key = current_edition())::int AS accredited,
              count(*) FILTER (WHERE u.badge_event_key = current_edition()
                                 AND u.badge_assigned_at >= now() - make_interval(mins => $1))::int AS recent
         FROM users u
        WHERE u.account_state = 'active'${scannerSubjectScope(fixtureOnly)}`,
      [ACCREDITATION_RECENT_MINUTES],
    );
    const row = rows[0]!;
    result.set(fixtureOnly, {
      eligible: row.eligible,
      accredited: row.accredited,
      recentArrivals: row.recent,
    });
  }
  return result;
}

function accreditationDeepLink(): string {
  return `${config.MOBILE_APP_SCHEME}://scan`;
}

export function buildAccreditationLiveProps(
  window: { endsAt: Date },
  counts: AccreditationCounts | undefined,
  inside: number | null,
  language: Language,
  now: Date,
): AccreditationLiveProps {
  const link = accreditationDeepLink();
  const eligible = counts?.eligible ?? 0;
  const recentArrivals = counts?.recentArrivals ?? 0;
  return {
    v: LIVE_ACTIVITY_PROPS_VERSION,
    kind: "accreditation",
    phase: "live",
    accredited: counts?.accredited ?? 0,
    eligible,
    inside,
    recentArrivals,
    endsAt: window.endsAt.toISOString(),
    scanUrl: link,
    url: link,
    labels: accreditationLiveLabels(language, { eligible, recentArrivals }),
    updatedAt: now.toISOString(),
  };
}
