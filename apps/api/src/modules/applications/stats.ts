import type {
  InternalDecisionWaveCount,
  StatisticsParticipantStatus,
} from "@hackos/shared/statistics";
import { pool } from "../../db/pool.js";
import { NotFoundError } from "../../lib/errors.js";
import { STATISTICS_BASE_PANEL_KEYS } from "../statistics/catalog.js";
import type { StatisticsConfig, TemplateField } from "./schemas.js";
import { requireApplication } from "./service.js";

/**
 * Pre-event statistics (H27, capability LOGISTICS_STATS). Counts by status,
 * the confirmation lifecycle, submission/confirmation time series (per day, per
 * hour-of-day, per day-of-week), time-to-confirm summary, an optional
 * template-field histogram, and shirt-size / food-intolerance distributions.
 *
 * Application-scope panels can select confirmed participants or every submitted
 * response; draft responses are excluded in both modes. Direct callers retain
 * the historical confirmed-only logistics default.
 */

interface Counts {
  [status: string]: number;
}

/** A decline that was the applicant leaving the waitlist: no place was ever offered. */
const LEFT_WAITLIST =
  "r.status = 'declined' AND r.waitlist_withdrawn_at IS NOT NULL AND r.declined_at = r.waitlist_withdrawn_at";

export const fieldPanelKey = (key: string) => `field:${key.toLowerCase()}`;

export type StatisticsParticipantFilter =
  | "confirmed"
  | "submitted"
  | readonly StatisticsParticipantStatus[];

export function participantStatusCondition(filter: StatisticsParticipantFilter): string {
  if (typeof filter === "string") {
    return filter === "confirmed" ? "r.status = 'confirmed'" : "r.status <> 'draft'";
  }
  if (filter.length === 0) return "r.status <> 'draft'";
  const statusLiterals: Record<StatisticsParticipantStatus, string> = {
    confirmed: "'confirmed'",
    accepted_internal: "'accepted_internal'",
    accepted: "'accepted'",
  };
  const statuses = filter.map((status) => statusLiterals[status]);
  if (statuses.some((status) => !status)) throw new Error("Invalid statistics participant status");
  return `r.status IN (${statuses.join(", ")})`;
}

export type StatisticsPanelDecision = {
  panelKey: string;
  rolePosition: number;
  state: "allow" | "deny" | "inherit";
};

/** H8 resolver: highest role position with an explicit decision wins. */
export function resolveStatisticsPanelDecisions(
  decisions: StatisticsPanelDecision[],
): Map<string, "allow" | "deny"> {
  const byPanel = new Map<string, StatisticsPanelDecision>();
  for (const decision of decisions) {
    const panelKey = decision.panelKey;
    const current = byPanel.get(panelKey);
    if (
      decision.state !== "inherit" &&
      (!current ||
        decision.rolePosition > current.rolePosition ||
        (decision.rolePosition === current.rolePosition && decision.state === "deny"))
    ) {
      byPanel.set(panelKey, { ...decision, panelKey });
    }
  }
  return new Map(
    [...byPanel.entries()].map(
      ([panelKey, decision]) => [panelKey, decision.state as "allow" | "deny"] as const,
    ),
  );
}

export function resolveStatisticsPanelAccess(decisions: StatisticsPanelDecision[]): Set<string> {
  return new Set(
    [...resolveStatisticsPanelDecisions(decisions)]
      .filter(([, state]) => state === "allow")
      .map(([panelKey]) => panelKey),
  );
}

export function statisticsPanelKeys(
  template: Array<{
    key: string;
    kind: string;
    statistics?: Pick<StatisticsConfig, "enabled">;
  }>,
) {
  return new Set([
    ...STATISTICS_BASE_PANEL_KEYS,
    ...template
      .filter((field) => field.statistics?.enabled === true)
      .map((field) => fieldPanelKey(field.key)),
  ]);
}

const INTERNAL_DECISION_STATUSES = new Set([
  "accepted_internal",
  "rejected_internal",
  "waitlist_internal",
]);

type StatsRow = Record<string, unknown> | undefined;

// H8: the retired static `type` is replaced by the name of the form's
// highest-position granted role — derived from grants_role_ids so it can
// never drift from what the form actually grants.
async function readGrantedRoleName(applicationId: number): Promise<string | null> {
  const { rows: grantedRoleRows } = await pool.query(
    `SELECT r.name AS granted_role_name
       FROM application_grants_roles agr
       JOIN roles r ON r.id = agr.role_id AND r.deleted_at IS NULL
      WHERE agr.application_id = $1
      ORDER BY r.position DESC
      LIMIT 1`,
    [applicationId],
  );
  return (grantedRoleRows[0]?.granted_role_name as string | undefined) ?? null;
}

async function readStatusBreakdown(applicationId: number) {
  const statusCounts = await pool.query<{ status: string; wave: number | null; n: number }>(
    `SELECT r.status,
            CASE WHEN r.status IN ('accepted_internal', 'rejected_internal', 'waitlist_internal')
                     AND r.decision_sent_at IS NULL THEN r.decision_wave END AS wave,
            count(*)::int AS n
     FROM application_responses r
     JOIN users u ON u.id = r.user_id AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     WHERE r.application_id = $1 AND r.status <> 'draft'
     GROUP BY r.status, wave ORDER BY wave, r.status`,
    [applicationId],
  );
  const byStatus: Counts = {};
  const internalDecisionsByWave: InternalDecisionWaveCount[] = [];
  for (const { status, wave, n } of statusCounts.rows) {
    byStatus[status] = (byStatus[status] ?? 0) + n;
    if (wave !== null && INTERNAL_DECISION_STATUSES.has(status)) {
      internalDecisionsByWave.push({
        wave,
        status: status as InternalDecisionWaveCount["status"],
        count: n,
      });
    }
  }
  return { byStatus, internalDecisionsByWave };
}

async function readDraftCount(applicationId: number): Promise<number> {
  const draftCount = await pool.query(
    `SELECT count(*)::int AS n FROM application_responses r
     JOIN users u ON u.id = r.user_id AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     WHERE r.application_id = $1 AND r.status = 'draft'`,
    [applicationId],
  );
  return Number(draftCount.rows[0]?.n ?? 0);
}

// Funnel among sent decisions (H27): sent, still-in-window, expired,
// declined, confirmed. Rejection is an application outcome, not a new
// confirmation status, so it is counted from the existing `rejected` state.
async function readFunnel(applicationId: number): Promise<StatsRow> {
  const funnel = await pool.query(
    `SELECT
       count(*) FILTER (WHERE r.decision_sent_at IS NOT NULL AND r.status IN ('accepted','confirmed','declined','expired') AND NOT (${LEFT_WAITLIST}))::int AS sent,
       count(*) FILTER (WHERE r.status = 'accepted' AND r.decision_sent_at IS NOT NULL)::int AS still_in_window,
       count(*) FILTER (WHERE r.status = 'expired')::int AS expired,
       count(*) FILTER (WHERE r.status = 'declined' AND NOT (${LEFT_WAITLIST}))::int AS declined,
       count(*) FILTER (WHERE ${LEFT_WAITLIST})::int AS left_waitlist,
       count(*) FILTER (WHERE r.status = 'confirmed')::int AS confirmed,
       count(*) FILTER (WHERE r.status = 'rejected')::int AS rejected
     FROM application_responses r
     JOIN users u ON u.id = r.user_id AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     WHERE r.application_id = $1`,
    [applicationId],
  );
  return funnel.rows[0];
}

// Time series of submissions and confirmations (anonymized applicants excluded).
async function readTimeSeries(applicationId: number) {
  const submissionsByDay = await pool.query(
    `SELECT to_char(date_trunc('day', r.submitted_at), 'YYYY-MM-DD') AS bucket, count(*)::int AS n
     FROM application_responses r
     JOIN users u ON u.id = r.user_id AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     WHERE r.application_id = $1 AND r.submitted_at IS NOT NULL
     GROUP BY bucket ORDER BY bucket`,
    [applicationId],
  );
  const confirmationsByDay = await pool.query(
    `SELECT to_char(date_trunc('day', r.confirmed_at), 'YYYY-MM-DD') AS bucket, count(*)::int AS n
     FROM application_responses r
     JOIN users u ON u.id = r.user_id AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     WHERE r.application_id = $1 AND r.confirmed_at IS NOT NULL
     GROUP BY bucket ORDER BY bucket`,
    [applicationId],
  );
  const submissionsByHour = await pool.query(
    `SELECT extract(hour FROM r.submitted_at)::int AS hour, count(*)::int AS n
     FROM application_responses r
     JOIN users u ON u.id = r.user_id AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     WHERE r.application_id = $1 AND r.submitted_at IS NOT NULL
     GROUP BY hour ORDER BY hour`,
    [applicationId],
  );
  const submissionsByDow = await pool.query(
    `SELECT extract(dow FROM r.submitted_at)::int AS dow, count(*)::int AS n
     FROM application_responses r
     JOIN users u ON u.id = r.user_id AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     WHERE r.application_id = $1 AND r.submitted_at IS NOT NULL
     GROUP BY dow ORDER BY dow`,
    [applicationId],
  );
  return {
    submissions_by_day: submissionsByDay.rows,
    confirmations_by_day: confirmationsByDay.rows,
    submissions_by_hour_of_day: submissionsByHour.rows,
    submissions_by_day_of_week: submissionsByDow.rows,
  };
}

// Hours from decision_sent_at to confirmed_at: avg + median.
async function readTimeToConfirm(applicationId: number): Promise<StatsRow> {
  const timeToConfirm = await pool.query(
    `SELECT
       count(*)::int AS sample_count,
       avg(extract(epoch FROM (confirmed_at - decision_sent_at)) / 3600.0) AS avg_hours,
       percentile_cont(0.5) WITHIN GROUP
         (ORDER BY extract(epoch FROM (confirmed_at - decision_sent_at)) / 3600.0) AS median_hours
     FROM application_responses r
     JOIN users u ON u.id = r.user_id
     WHERE r.application_id = $1 AND r.confirmed_at IS NOT NULL AND r.decision_sent_at IS NOT NULL
       AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false`,
    [applicationId],
  );
  return timeToConfirm.rows[0];
}

// Legacy direct callers retain confirmed-only logistics statistics. The
// application-scope query can explicitly select all submitted applicants.
async function readLogisticsCounts(
  applicationId: number,
  logisticsFilter: StatisticsParticipantFilter,
) {
  const shirtSizes = await pool.query(
    `SELECT u.shirt_size AS value, count(*)::int AS n
     FROM application_responses r JOIN users u ON u.id = r.user_id
     WHERE r.application_id = $1 AND ${participantStatusCondition(logisticsFilter)} AND u.shirt_size IS NOT NULL
       AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     GROUP BY u.shirt_size ORDER BY n DESC`,
    [applicationId],
  );

  const intolerances = await pool.query(
    `SELECT fi.id AS intolerance_id, fi.label,
            count(*)::int AS n
     FROM application_responses r
     JOIN users u ON u.id = r.user_id
     JOIN LATERAL unnest(u.food_intolerances) AS uid(id) ON true
     JOIN food_intolerances fi ON fi.id = uid.id
     WHERE r.application_id = $1 AND ${participantStatusCondition(logisticsFilter)} AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     GROUP BY fi.id, fi.label ORDER BY n DESC`,
    [applicationId],
  );
  return { shirtSizes: shirtSizes.rows, intolerances: intolerances.rows };
}

function overviewOf(byStatus: Counts, funnel: StatsRow, timeToConfirm: StatsRow) {
  const count = (key: string) => Number(funnel?.[key] ?? 0);
  const sent = count("sent");
  const confirmed = count("confirmed");
  const submitted = Object.entries(byStatus).reduce(
    (total, [status, n]) => total + (status === "draft" ? 0 : n),
    0,
  );
  return {
    submitted,
    sent,
    confirmed,
    rejected: Number(funnel?.rejected ?? byStatus.rejected ?? 0),
    declined: count("declined"),
    left_waitlist: count("left_waitlist"),
    expired_confirmations: count("expired"),
    still_able_to_confirm: count("still_in_window"),
    confirmation_rate: sent > 0 ? confirmed / sent : null,
    average_confirmation_time_hours: toNum(timeToConfirm?.avg_hours),
  };
}

function timeToConfirmSummary(timeToConfirm: StatsRow) {
  return {
    avg: toNum(timeToConfirm?.avg_hours),
    median: toNum(timeToConfirm?.median_hours),
    count: Number(timeToConfirm?.sample_count ?? 0),
  };
}

export async function applicationStats(
  applicationId: number,
  field?: string,
  allowedPanels?: Set<string>,
  participantFilter: StatisticsParticipantFilter = "submitted",
  logisticsFilter: StatisticsParticipantFilter = "confirmed",
): Promise<Record<string, unknown>> {
  const app = await requireApplication(pool, applicationId);
  const grantedRoleName = await readGrantedRoleName(applicationId);
  const { byStatus, internalDecisionsByWave } = await readStatusBreakdown(applicationId);
  const draftCount = await readDraftCount(applicationId);
  const funnel = await readFunnel(applicationId);
  const timeSeries = await readTimeSeries(applicationId);
  const timeToConfirm = await readTimeToConfirm(applicationId);
  const logistics = await readLogisticsCounts(applicationId, logisticsFilter);

  const result: Record<string, unknown> = {
    application: {
      id: app.id,
      name: app.name,
      granted_role_name: grantedRoleName,
      capacity: app.capacity,
    },
    counts_by_status: byStatus,
    internal_decisions_by_wave: internalDecisionsByWave,
    draft_count: draftCount,
    overview: overviewOf(byStatus, funnel, timeToConfirm),
    time_series: timeSeries,
    time_to_confirm_hours: timeToConfirmSummary(timeToConfirm),
    shirt_sizes_confirmed: logistics.shirtSizes,
    food_intolerances_confirmed: logistics.intolerances,
  };

  if (field && (!allowedPanels || allowedPanels.has(fieldPanelKey(field)))) {
    result.field_histogram = await fieldHistogram(
      applicationId,
      app.template,
      field,
      participantFilter,
    );
  }
  result.field_distributions = await reportableFieldDistributions(
    applicationId,
    app.template,
    allowedPanels,
    participantFilter,
  );

  if (allowedPanels) filterStatisticsPanels(result, allowedPanels);

  return result;
}

const OVERVIEW_RESULT_KEYS = [
  "overview",
  "counts_by_status",
  "internal_decisions_by_wave",
  "draft_count",
  "time_to_confirm_hours",
];

const PANEL_RESULT_KEYS: Array<[panel: string, keys: string[]]> = [
  ["overview", OVERVIEW_RESULT_KEYS],
  ["shirt-sizes", ["shirt_sizes_confirmed"]],
  ["food-intolerances", ["food_intolerances_confirmed"]],
];

const TIME_SERIES_PANELS: Record<string, string> = {
  submissions_by_day: "applications-over-time",
  confirmations_by_day: "confirmations-over-time",
  submissions_by_hour_of_day: "applications-by-hour",
  submissions_by_day_of_week: "applications-by-day-of-week",
};

function filterStatisticsPanels(result: Record<string, unknown>, allowed: Set<string>): void {
  dropDisallowedResultKeys(result, allowed);
  dropDisallowedTimeSeries(result, allowed);
  result.field_distributions = (
    (result.field_distributions as Array<{ field: { key: string } }>) ?? []
  ).filter((panel) => allowed.has(fieldPanelKey(panel.field.key)));
  const histogram = result.field_histogram as { field?: string } | undefined;
  if (histogram && !allowed.has(fieldPanelKey(String(histogram.field)))) {
    delete result.field_histogram;
  }
}

function dropDisallowedResultKeys(result: Record<string, unknown>, allowed: Set<string>): void {
  for (const [panel, keys] of PANEL_RESULT_KEYS) {
    if (allowed.has(panel)) continue;
    for (const key of keys) delete result[key];
  }
}

function dropDisallowedTimeSeries(result: Record<string, unknown>, allowed: Set<string>): void {
  const timeSeries = result.time_series as Record<string, unknown> | undefined;
  if (!timeSeries) return;
  for (const [seriesKey, panelKey] of Object.entries(TIME_SERIES_PANELS)) {
    if (!allowed.has(panelKey)) delete timeSeries[seriesKey];
  }
  if (Object.keys(timeSeries).length === 0) delete result.time_series;
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  return Number(v);
}

/**
 * Value histogram for one template field across all responses. Multiselect
 * values are exploded so each chosen option counts once. Field must exist in
 * the template.
 */
async function fieldHistogram(
  applicationId: number,
  template: TemplateField[],
  field: string,
  participantFilter: StatisticsParticipantFilter,
): Promise<{ field: string; buckets: Array<{ value: string; n: number }> }> {
  const def = template.find((f) => f.key === field);
  if (!def) throw new NotFoundError(`Template field "${field}" not found`, { field });

  return {
    field,
    buckets: await distributionBuckets(
      applicationId,
      def.key,
      def.kind,
      def.options ?? [],
      def.statistics,
      participantFilter,
    ),
  };
}

/**
 * H27: the dashboard is driven by the form definition, not a hand-maintained
 * list of demographic fields.
 */
async function reportableFieldDistributions(
  applicationId: number,
  template: TemplateField[],
  allowedPanels?: Set<string>,
  participantFilter: StatisticsParticipantFilter = "submitted",
) {
  const fields = template.filter(
    (field) =>
      field.statistics?.enabled === true &&
      (!allowedPanels || allowedPanels.has(fieldPanelKey(field.key))),
  );
  return Promise.all(
    fields.map(async (field) => ({
      field: {
        key: field.key,
        kind: field.kind,
        label: field.label,
        options: field.options ?? [],
        statistics: field.statistics ?? null,
      },
      buckets: await distributionBuckets(
        applicationId,
        field.key,
        field.kind,
        field.options ?? [],
        field.statistics,
        participantFilter,
      ),
    })),
  );
}

type BucketSql = (statusCondition: string, kind: string) => string;

function multiselectBucketsSql(statusCondition: string): string {
  return `SELECT elem AS value, count(*)::int AS n
         FROM application_responses r
         JOIN users u ON u.id = r.user_id
         JOIN LATERAL jsonb_array_elements_text(
                CASE WHEN jsonb_typeof(r.responses -> $2) = 'array'
                     THEN r.responses -> $2 ELSE '[]'::jsonb END) AS elem ON true
        WHERE r.application_id = $1 AND ${statusCondition}
          AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
        GROUP BY elem ORDER BY n DESC, elem`;
}

// Library-backed answers store the catalog id; chart the catalog name (H13, H54).
function libraryBucketsSql(statusCondition: string, kind: string): string {
  return `SELECT COALESCE(un.name, r.responses ->> $2) AS value, count(*)::int AS n
         FROM application_responses r
         JOIN users u ON u.id = r.user_id
         LEFT JOIN ${kind === "university" ? "universities" : "university_degrees"} un ON un.id = CASE
           WHEN r.responses ->> $2 ~ '^[0-9]+$' THEN (r.responses ->> $2)::integer
           ELSE NULL
         END
        WHERE r.application_id = $1 AND ${statusCondition} AND r.responses ? $2
          AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
        GROUP BY value ORDER BY n DESC, value`;
}

// City answers are structured ({city, province, country}); chart "City, Province, Country".
function cityBucketsSql(statusCondition: string): string {
  return `SELECT concat_ws(', ',
                NULLIF(btrim(r.responses -> $2 ->> 'city'), ''),
                NULLIF(btrim(r.responses -> $2 ->> 'province'), ''),
                NULLIF(btrim(r.responses -> $2 ->> 'country'), '')) AS value,
              count(*)::int AS n
         FROM application_responses r
         JOIN users u ON u.id = r.user_id
        WHERE r.application_id = $1 AND ${statusCondition}
          AND jsonb_typeof(r.responses -> $2) = 'object'
          AND btrim(COALESCE(r.responses -> $2 ->> 'city', '')) <> ''
          AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
        GROUP BY value ORDER BY n DESC, value`;
}

function checkboxBucketsSql(statusCondition: string): string {
  return `SELECT CASE WHEN r.responses ->> $2 = 'true' THEN 'true' ELSE 'false' END AS value,
              count(*)::int AS n
         FROM application_responses r
         JOIN users u ON u.id = r.user_id
        WHERE r.application_id = $1 AND ${statusCondition}
          AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
        GROUP BY value ORDER BY value DESC`;
}

function genericBucketsSql(statusCondition: string): string {
  return `SELECT r.responses ->> $2 AS value, count(*)::int AS n
       FROM application_responses r
       JOIN users u ON u.id = r.user_id
      WHERE r.application_id = $1 AND ${statusCondition} AND r.responses ? $2
        AND r.responses ->> $2 IS NOT NULL AND r.responses ->> $2 <> ''
        AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
      GROUP BY value ORDER BY n DESC, value`;
}

const BUCKET_QUERIES: Record<string, BucketSql> = {
  multiselect: multiselectBucketsSql,
  university: libraryBucketsSql,
  degree: libraryBucketsSql,
  city: cityBucketsSql,
  checkbox: checkboxBucketsSql,
};

async function distributionBuckets(
  applicationId: number,
  key: string,
  kind: string,
  options: Array<{ value: string }> = [],
  statistics?: StatisticsConfig,
  participantFilter: StatisticsParticipantFilter = "submitted",
): Promise<Array<{ value: string; n: number }>> {
  if (statistics?.transformation === "age" || statistics?.transformation === "study_level") {
    return transformedDistributionBuckets(applicationId, key, statistics, participantFilter);
  }
  if (
    kind === "number" &&
    (statistics?.aggregation === "sum" || statistics?.aggregation === "average")
  ) {
    return numericAggregateBuckets(applicationId, key, statistics.aggregation, participantFilter);
  }

  const sql = (BUCKET_QUERIES[kind] ?? genericBucketsSql)(
    participantStatusCondition(participantFilter),
    kind,
  );
  const result = await pool.query(sql, [applicationId, key]);
  const rows = result.rows as Array<{ value: string; n: number }>;

  return mergeConfiguredStatisticsBuckets(rows, options, kind);
}

/** Keep the configured value domain visible even when a value has no current
 * responses. Response-only values are retained for old form versions that
 * may contain an option removed from the current definition. */
export function mergeConfiguredStatisticsBuckets(
  rows: Array<{ value: string; n: number }>,
  options: Array<{ value: string }> = [],
  kind?: string,
): Array<{ value: string; n: number }> {
  const configured = [...new Set(options.map((option) => option.value))];
  if (kind === "checkbox" && configured.length === 0) configured.push("true", "false");
  const byValue = new Map(rows.map((row) => [String(row.value), Number(row.n)]));
  const known = new Set(configured);
  return [
    ...configured.map((value) => ({ value, n: byValue.get(value) ?? 0 })),
    ...rows
      .filter((row) => !known.has(String(row.value)))
      .map((row) => ({ value: String(row.value), n: Number(row.n) })),
  ];
}

async function numericAggregateBuckets(
  applicationId: number,
  key: string,
  aggregation: "sum" | "average",
  participantFilter: StatisticsParticipantFilter,
): Promise<Array<{ value: string; n: number }>> {
  const { rows } = await pool.query(
    `SELECT CASE WHEN $3 = 'sum' THEN 'total' ELSE 'average' END AS value,
            CASE WHEN $3 = 'sum' THEN SUM((r.responses ->> $2)::numeric)
                 ELSE AVG((r.responses ->> $2)::numeric)
            END AS n
       FROM application_responses r
       JOIN users u ON u.id = r.user_id
      WHERE r.application_id = $1 AND ${participantStatusCondition(participantFilter)}
        AND r.responses ->> $2 ~ '^[-+]?[0-9]+(\\.[0-9]+)?$'
        AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
      HAVING count(*) > 0`,
    [applicationId, key, aggregation],
  );
  return rows.map((row: { value: string; n: number | string }) => ({
    value: row.value,
    n: Number(row.n),
  }));
}

/**
 * Derived panels are aggregated in SQL. In particular, age never crosses the
 * API boundary as a date of birth. New templates collect only a birth year;
 * legacy full-date answers remain readable. The event start is a stable
 * reference; a missing schedule falls back to the database date only for old
 * deployments that predate event timing configuration.
 */
async function transformedDistributionBuckets(
  applicationId: number,
  key: string,
  statistics: StatisticsConfig,
  participantFilter: StatisticsParticipantFilter,
): Promise<Array<{ value: string; n: number }>> {
  if (statistics.transformation === "age") {
    const { rows } = await pool.query(
      `WITH reference AS (
         SELECT COALESCE(
                  (ec.event_starts_at AT TIME ZONE ec.timezone)::date,
                  (ec.hacking_starts_at AT TIME ZONE ec.timezone)::date,
                  CURRENT_DATE
                ) AS event_date
           FROM event_config ec WHERE ec.id = 1
       )
       SELECT CASE
                WHEN r.responses ->> $2 ~ '^\\d{4}$'
                  THEN extract(year FROM reference.event_date)::int - (r.responses ->> $2)::int
                ELSE extract(year FROM age(reference.event_date, (r.responses ->> $2)::date))::int
              END AS value,
              count(*)::int AS n
         FROM application_responses r
         JOIN users u ON u.id = r.user_id
         CROSS JOIN reference
        WHERE r.application_id = $1 AND ${participantStatusCondition(participantFilter)}
          AND (r.responses ->> $2 ~ '^\\d{4}$' OR r.responses ->> $2 ~ '^\\d{4}-\\d{2}-\\d{2}$')
          AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
        GROUP BY value ORDER BY value`,
      [applicationId, key],
    );
    return rows.map((row: { value: number; n: number }) => ({
      value: String(row.value),
      n: Number(row.n),
    }));
  }

  const programYears = statistics.program_years ?? 4;
  const { rows } = await pool.query(
    `WITH reference AS (
       SELECT extract(
                year FROM COALESCE(event_starts_at, hacking_starts_at, CURRENT_TIMESTAMP)
                AT TIME ZONE timezone
              )::int AS year
         FROM event_config WHERE id = 1
     ), answers AS (
       SELECT NULLIF(r.responses ->> $2, '')::int AS graduation_year,
              reference.year
         FROM application_responses r
         JOIN users u ON u.id = r.user_id
         CROSS JOIN reference
        WHERE r.application_id = $1 AND ${participantStatusCondition(participantFilter)}
          AND r.responses ->> $2 ~ '^\\d{4}$'
          AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     )
     SELECT CASE
       WHEN graduation_year - year = 0 THEN 'final_year'
       WHEN graduation_year - year BETWEEN 1 AND $3 - 2 THEN 'year_' || ($3 - (graduation_year - year))::text
       WHEN graduation_year - year = $3 - 1 THEN 'year_1'
       ELSE 'other'
     END AS value, count(*)::int AS n
       FROM answers
      GROUP BY value
      ORDER BY CASE value
        WHEN 'final_year' THEN 0 WHEN 'year_3' THEN 1 WHEN 'year_2' THEN 2
        WHEN 'year_1' THEN 3 ELSE 4 END`,
    [applicationId, key, programYears],
  );
  return rows.map((row: { value: string; n: number }) => ({
    value: row.value,
    n: Number(row.n),
  }));
}
