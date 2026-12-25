import { pool } from "../../db/pool.js";
import { isSyntheticOperator, scannerSubjectScope } from "../../lib/fixture-subject-scope.js";
import { scannableActivitySql, scannableCategoriesParam } from "../../lib/scannable.js";
import { occupancyEstimate } from "./presence.js";

export interface ActivityAggregate {
  activityId: number;
  name: string;
  category: string;
  count: number;
  distinctPeople: number;
  repeats: number;
  /** Clients fall back to English, then this (H50). */
  primaryLanguage: string;
  nameI18n: Record<string, string>;
  descriptionI18n: Record<string, string | null>;
}

/** H25-H27: LEFT JOIN keeps activities with no logs. */
async function aggregateActivities(
  where: string,
  params: unknown[] = [],
): Promise<ActivityAggregate[]> {
  const { rows } = await pool.query(
    `SELECT a.id, a.name, a.category, a.primary_language, a.name_i18n, a.description_i18n,
            count(u.id)::int AS count,
            count(DISTINCT u.id)::int AS distinct_people
       FROM activities a
       LEFT JOIN activity_logs al ON al.activity_id = a.id
       LEFT JOIN users u ON u.id = al.user_id
        AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
       LEFT JOIN schedule s ON s.id = a.schedule_id
      WHERE a.event_key = current_edition() AND (${where})
      GROUP BY a.id, a.name, a.category, a.primary_language, a.name_i18n, a.description_i18n, s.starts_at
      ORDER BY s.starts_at ASC NULLS LAST, a.name ASC, a.id ASC`,
    params,
  );
  return rows.map(
    (r: {
      id: number;
      name: string;
      category: string;
      primary_language: string | null;
      name_i18n: Record<string, string> | null;
      description_i18n: Record<string, string | null> | null;
      count: number;
      distinct_people: number;
    }) => ({
      activityId: r.id,
      name: r.name,
      category: r.category,
      count: r.count,
      distinctPeople: r.distinct_people,
      repeats: r.count - r.distinct_people,
      primaryLanguage: r.primary_language ?? "es",
      nameI18n: r.name_i18n ?? {},
      descriptionI18n: r.description_i18n ?? {},
    }),
  );
}

/** H25, H26: meal categories come from the shared registry. */
function scannableWhere(category?: "meal" | "activity"): string {
  if (category === "meal") return "a.category = ANY($1::text[])";
  if (category === "activity")
    return "a.requires_scan = true AND NOT (a.category = ANY($1::text[]))";
  return scannableActivitySql();
}

/** H25, H26 */
export async function scannableActivities(
  category?: "meal" | "activity",
): Promise<ActivityAggregate[]> {
  return aggregateActivities(scannableWhere(category), [scannableCategoriesParam()]);
}

export interface ScannableSummary {
  people: number;
  /** People with at least one scan outside meals. */
  activityPeople: number;
  accredited: number;
  accreditedPeople: number;
}

/** H25-H27: one person counts once, however many activities they went to. */
export async function scannableSummary(category?: "meal" | "activity"): Promise<ScannableSummary> {
  const { rows } = await pool.query<ScannableSummary>(
    `WITH attended AS (
       SELECT al.user_id, bool_or(NOT (a.category = ANY($1::text[]))) AS beyond_meals
         FROM activity_logs al
         JOIN activities a ON a.id = al.activity_id AND a.event_key = current_edition()
        WHERE ${scannableWhere(category)}
        GROUP BY al.user_id
     )
     SELECT count(at.user_id)::int AS people,
            (count(*) FILTER (WHERE at.beyond_meals))::int AS "activityPeople",
            (count(*) FILTER (WHERE u.badge_event_key = current_edition()))::int AS accredited,
            (count(at.user_id) FILTER (WHERE u.badge_event_key = current_edition()))::int
              AS "accreditedPeople"
       FROM users u
       LEFT JOIN attended at ON at.user_id = u.id
      WHERE u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false`,
    [scannableCategoriesParam()],
  );
  return rows[0] as ScannableSummary;
}

/** H8 */
export async function accreditationCountsByRole() {
  const { rows } = await pool.query(
    `SELECT COALESCE(uern.role_name, 'Unassigned') AS role, count(*)::int AS count
       FROM users u
       LEFT JOIN user_effective_role_name uern ON uern.user_id = u.id
      WHERE u.badge_event_key = current_edition()
        AND u.account_state = 'active' AND u.anonymized_at IS NULL
        AND u.is_test_account = false
      GROUP BY role ORDER BY role`,
  );
  return rows.map((row) => ({ role: String(row.role), count: Number(row.count) }));
}

/** H27: buckets are UTC hours; clients localize. */
export async function hourlyFlow() {
  const accreditations = await pool.query<{ bucket: Date; n: number }>(
    `SELECT date_trunc('hour', first_check_in) AS bucket, count(*)::int AS n
       FROM (
         SELECT min(c.checked_in_at) AS first_check_in
           FROM check_in_logs c
           JOIN users u ON u.id = c.user_id
            AND u.account_state = 'active' AND u.anonymized_at IS NULL
            AND u.is_test_account = false
          WHERE c.event_key = current_edition()
          GROUP BY c.user_id
       ) AS accredited
      GROUP BY 1 ORDER BY 1`,
  );
  const scans = await pool.query<{ bucket: Date; meal: boolean; n: number }>(
    `SELECT date_trunc('hour', al.logged_at) AS bucket,
            (a.category = ANY($1::text[])) AS meal,
            count(*)::int AS n
       FROM activity_logs al
       JOIN activities a ON a.id = al.activity_id AND a.event_key = current_edition()
       JOIN users u ON u.id = al.user_id
        AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
      WHERE ${scannableActivitySql()}
      GROUP BY 1, 2 ORDER BY 1`,
    [scannableCategoriesParam()],
  );
  const toRow = (row: { bucket: Date; n: number }) => ({
    bucket: row.bucket.toISOString(),
    n: row.n,
  });
  return {
    accreditations: accreditations.rows.map(toRow),
    meals: scans.rows.filter((row) => row.meal).map(toRow),
    activities: scans.rows.filter((row) => !row.meal).map(toRow),
  };
}

/** H27: mandatory challenges take every project, so they are left out. */
export async function projectStats() {
  const projects = `FROM repos r
      WHERE r.event_key = current_edition() AND r.is_test_account = false
        AND r.submission_status = 'submitted'`;
  const total = await pool.query<{ n: number }>(`SELECT count(*)::int AS n ${projects}`);
  const challenges = await pool.query<{
    challengeId: number;
    title: string;
    titleI18n: Record<string, string> | null;
    projects: number;
  }>(
    `SELECT c.id AS "challengeId", c.title, c.title_i18n AS "titleI18n",
            count(r.id)::int AS projects
       FROM challenges c
       LEFT JOIN project_challenges pc ON pc.challenge_id = c.id
       LEFT JOIN repos r ON r.id = pc.repo_id AND r.is_test_account = false
        AND r.submission_status = 'submitted'
      WHERE c.event_key = current_edition() AND c.is_test_account = false
        AND c.mandatory = false AND c.visibility = 'visible'
      GROUP BY c.id
      ORDER BY projects DESC, c.title, c.id`,
  );
  return { total: total.rows[0]?.n ?? 0, challenges: challenges.rows };
}

/** H27 */
export async function logisticsStats() {
  const accredited = await pool.query(
    `SELECT count(*)::int AS n FROM users
      WHERE badge_event_key = current_edition()
        AND account_state = 'active' AND anonymized_at IS NULL
        AND is_test_account = false`,
  );
  const occ = await occupancyEstimate({ actorId: null });
  const meals = await scannableActivities("meal");
  const activities = await scannableActivities("activity");
  const accreditedByRole = await accreditationCountsByRole();
  const hourly = await hourlyFlow();
  const roles = await scannerRoleStats();
  const projects = await projectStats();
  // H24/H27: intersects the same presence estimate as the denominator.
  const presentAttendance = await pool.query<{ activity_id: number; people: number }>(
    `SELECT al.activity_id, count(DISTINCT al.user_id)::int AS people
       FROM activity_logs al
       JOIN activities a ON a.id = al.activity_id AND a.event_key = current_edition()
      WHERE al.user_id = ANY($1::int[])
      GROUP BY al.activity_id`,
    [occ.present],
  );
  const presentByActivity = new Map(
    presentAttendance.rows.map((row) => [row.activity_id, row.people]),
  );

  return {
    accreditedCount: accredited.rows[0].n as number,
    currentlyPresent: occ.presentCount,
    accreditedByRole,
    attendanceByRole: roles.map(({ role, eligible, accredited, inside }) => ({
      role,
      eligible,
      accredited,
      inside,
    })),
    projects,
    hourly,
    meals: meals.map((m) => ({
      activityId: m.activityId,
      name: m.name,
      served: m.count,
      distinctPeople: m.distinctPeople,
      repeats: m.repeats,
      presentAttendees: presentByActivity.get(m.activityId) ?? 0,
    })),
    activities: activities.map((a) => ({
      activityId: a.activityId,
      name: a.name,
      category: a.category,
      scans: a.count,
      attendees: a.distinctPeople,
      repeats: a.repeats,
      presentAttendees: presentByActivity.get(a.activityId) ?? 0,
    })),
  };
}

/**
 * H8, H27: "eligible" is the role-derived event access used by app entry, regardless of
 * application status.
 */
export type ScannerRole = string;

export async function scannerRoleStats(actorId?: number): Promise<
  Array<{
    role: ScannerRole;
    eligible: number;
    accredited: number;
    inside: number;
    /** H8: kept for installed clients with the staff filter. */
    hasCapabilities: boolean;
  }>
> {
  const fixtureOnly = actorId != null && (await isSyntheticOperator(pool, actorId));
  const subjectScope = scannerSubjectScope(fixtureOnly);
  const { rows } = await pool.query<{
    role: ScannerRole;
    eligible: number;
    accredited: number;
    user_ids: number[];
    has_capabilities: boolean;
  }>(
    `WITH classified AS (
       SELECT u.id, (u.badge_event_key = current_edition()) AS has_badge,
              COALESCE(uern.role_name, 'Unassigned') AS role,
              EXISTS (SELECT 1 FROM user_effective_capabilities uec WHERE uec.user_id = u.id) AS has_capabilities,
              EXISTS (
                SELECT 1 FROM user_event_access uea WHERE uea.user_id = u.id
              ) AS has_event_access
         FROM users u
         LEFT JOIN user_effective_role_name uern ON uern.user_id = u.id
        WHERE u.account_state = 'active' AND u.anonymized_at IS NULL ${subjectScope}
     )
     SELECT role,
            count(*) FILTER (WHERE has_event_access)::int AS eligible,
            count(*) FILTER (WHERE has_badge)::int AS accredited,
            array_agg(id) AS user_ids,
            has_capabilities
       FROM classified
      GROUP BY role, has_capabilities
      ORDER BY role, has_capabilities`,
  );

  const occ = await occupancyEstimate({ actorId: actorId ?? null });
  const present = new Set(occ.present);

  return rows.map((row) => ({
    role: row.role,
    eligible: row.eligible,
    accredited: row.accredited,
    inside: row.user_ids.filter((id) => present.has(id)).length,
    hasCapabilities: Boolean(row.has_capabilities),
  }));
}
