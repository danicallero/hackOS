import type {
  InternalDecisionWaveCount,
  StatisticsParticipantStatus,
} from "@hackos/shared/statistics";
import { pool } from "../../db/pool.js";
import { NotFoundError } from "../../lib/errors.js";
import { STATISTICS_BASE_PANEL_KEYS } from "../statistics/catalog.js";
import type { StatisticsConfig, TemplateField } from "./schemas.js";
import { type ApplicationRow, requireApplication } from "./service.js";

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
  const application = await requireApplication(pool, applicationId);
  const [result] = await applicationStatsMany([
    { application, allowedPanels, participantFilter, logisticsFilter },
  ]);
  if (!result) throw new NotFoundError("Application not found");
  if (field && (!allowedPanels || allowedPanels.has(fieldPanelKey(field)))) {
    result.field_histogram = await fieldHistogram(
      applicationId,
      application.template,
      field,
      participantFilter,
    );
  }
  return result;
}

export async function applicationStatsMany(
  scopes: Array<{
    application: ApplicationRow;
    allowedPanels?: Set<string>;
    participantFilter: StatisticsParticipantFilter;
    logisticsFilter?: StatisticsParticipantFilter;
  }>,
): Promise<Record<string, unknown>[]> {
  if (scopes.length === 0) return [];
  const ids = scopes.map(({ application }) => application.id);
  const filterRows = scopes.map(
    ({ application, participantFilter, logisticsFilter = participantFilter }) => ({
      id: application.id,
      statuses:
        logisticsFilter === "confirmed"
          ? ["confirmed"]
          : logisticsFilter === "submitted"
            ? []
            : [...logisticsFilter],
    }),
  );
  const filters = JSON.stringify(filterRows);
  const selected = `JOIN jsonb_to_recordset($2::jsonb) AS f(id int, statuses text[])
    ON f.id = r.application_id AND
      (CASE WHEN cardinality(f.statuses) = 0 THEN r.status <> 'draft' ELSE r.status::text = ANY(f.statuses) END)`;
  const [
    liveApplications,
    roleRows,
    statusRows,
    funnelRows,
    seriesRows,
    timeRows,
    shirtRows,
    foodRows,
    distributions,
  ] = await Promise.all([
    pool.query(
      `SELECT id FROM applications WHERE id = ANY($1::int[]) AND event_key = current_edition()`,
      [ids],
    ),
    pool.query(
      `SELECT DISTINCT ON (agr.application_id) agr.application_id, roles.name
      FROM application_grants_roles agr JOIN roles ON roles.id = agr.role_id AND roles.deleted_at IS NULL
      WHERE agr.application_id = ANY($1::int[]) ORDER BY agr.application_id, roles.position DESC`,
      [ids],
    ),
    pool.query(
      `SELECT r.application_id, r.status,
      CASE WHEN r.status IN ('accepted_internal', 'rejected_internal', 'waitlist_internal')
        AND r.decision_sent_at IS NULL THEN r.decision_wave END AS wave, count(*)::int AS n
      FROM application_responses r JOIN users u ON u.id = r.user_id
      WHERE r.application_id = ANY($1::int[]) AND u.account_state = 'active'
        AND u.anonymized_at IS NULL AND u.is_test_account = false
      GROUP BY r.application_id, r.status, wave ORDER BY r.application_id, wave, r.status`,
      [ids],
    ),
    pool.query(
      `SELECT r.application_id,
       count(*) FILTER (WHERE r.decision_sent_at IS NOT NULL AND r.status IN ('accepted','confirmed','declined','expired') AND NOT (${LEFT_WAITLIST}))::int AS sent,
       count(*) FILTER (WHERE r.status = 'accepted' AND r.decision_sent_at IS NOT NULL)::int AS still_in_window,
       count(*) FILTER (WHERE r.status = 'expired')::int AS expired,
       count(*) FILTER (WHERE r.status = 'declined' AND NOT (${LEFT_WAITLIST}))::int AS declined,
       count(*) FILTER (WHERE ${LEFT_WAITLIST})::int AS left_waitlist,
       count(*) FILTER (WHERE r.status = 'confirmed')::int AS confirmed,
       count(*) FILTER (WHERE r.status = 'rejected')::int AS rejected
      FROM application_responses r JOIN users u ON u.id = r.user_id
      WHERE r.application_id = ANY($1::int[]) AND u.account_state = 'active'
        AND u.anonymized_at IS NULL AND u.is_test_account = false GROUP BY r.application_id`,
      [ids],
    ),
    pool.query(
      `WITH responses AS (
      SELECT r.application_id, r.submitted_at, r.confirmed_at FROM application_responses r
      JOIN users u ON u.id = r.user_id WHERE r.application_id = ANY($1::int[])
        AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
    )
    SELECT application_id, 'submissions_by_day' AS kind, to_char(date_trunc('day', submitted_at), 'YYYY-MM-DD') AS bucket, count(*)::int AS n
      FROM responses WHERE submitted_at IS NOT NULL GROUP BY application_id, bucket
    UNION ALL SELECT application_id, 'confirmations_by_day', to_char(date_trunc('day', confirmed_at), 'YYYY-MM-DD'), count(*)::int
      FROM responses WHERE confirmed_at IS NOT NULL GROUP BY application_id, 3
    UNION ALL SELECT application_id, 'submissions_by_hour_of_day', extract(hour FROM submitted_at)::int::text, count(*)::int
      FROM responses WHERE submitted_at IS NOT NULL GROUP BY application_id, 3
    UNION ALL SELECT application_id, 'submissions_by_day_of_week', extract(dow FROM submitted_at)::int::text, count(*)::int
      FROM responses WHERE submitted_at IS NOT NULL GROUP BY application_id, 3`,
      [ids],
    ),
    pool.query(
      `SELECT r.application_id, count(*)::int AS sample_count,
      avg(extract(epoch FROM (confirmed_at - decision_sent_at)) / 3600.0) AS avg_hours,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (confirmed_at - decision_sent_at)) / 3600.0) AS median_hours
      FROM application_responses r JOIN users u ON u.id = r.user_id
      WHERE r.application_id = ANY($1::int[]) AND r.confirmed_at IS NOT NULL AND r.decision_sent_at IS NOT NULL
        AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false GROUP BY r.application_id`,
      [ids],
    ),
    pool.query(
      `SELECT r.application_id, u.shirt_size AS value, count(*)::int AS n
      FROM application_responses r JOIN users u ON u.id = r.user_id ${selected}
      WHERE r.application_id = ANY($1::int[]) AND u.shirt_size IS NOT NULL
        AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
      GROUP BY r.application_id, u.shirt_size ORDER BY n DESC`,
      [ids, filters],
    ),
    pool.query(
      `SELECT r.application_id, fi.id AS intolerance_id, fi.label, count(*)::int AS n
      FROM application_responses r JOIN users u ON u.id = r.user_id ${selected}
      JOIN LATERAL unnest(u.food_intolerances) AS uid(id) ON true JOIN food_intolerances fi ON fi.id = uid.id
      WHERE r.application_id = ANY($1::int[]) AND u.account_state = 'active'
        AND u.anonymized_at IS NULL AND u.is_test_account = false
      GROUP BY r.application_id, fi.id, fi.label ORDER BY n DESC`,
      [ids, filters],
    ),
    reportableFieldDistributionsMany(
      scopes.map(({ application, allowedPanels, participantFilter }) => ({
        applicationId: application.id,
        template: application.template,
        allowedPanels,
        participantFilter,
      })),
    ),
  ]);
  const liveIds = new Set(liveApplications.rows.map((row) => row.id));
  if (ids.some((id) => !liveIds.has(id))) throw new NotFoundError("Application not found");
  return scopes.map(({ application, allowedPanels }, index) => {
    const id = application.id;
    const statuses: Counts = {};
    const waves: InternalDecisionWaveCount[] = [];
    let drafts = 0;
    for (const row of statusRows.rows.filter((item) => item.application_id === id)) {
      if (row.status === "draft") {
        drafts = Number(row.n);
        continue;
      }
      statuses[row.status] = (statuses[row.status] ?? 0) + Number(row.n);
      if (row.wave !== null && INTERNAL_DECISION_STATUSES.has(row.status))
        waves.push({ wave: row.wave, status: row.status, count: row.n });
    }
    const timeSeries: Record<string, Array<Record<string, unknown>>> = {
      submissions_by_day: [],
      confirmations_by_day: [],
      submissions_by_hour_of_day: [],
      submissions_by_day_of_week: [],
    };
    for (const row of seriesRows.rows.filter((item) => item.application_id === id)) {
      const key =
        row.kind === "submissions_by_hour_of_day"
          ? "hour"
          : row.kind === "submissions_by_day_of_week"
            ? "dow"
            : "bucket";
      timeSeries[row.kind]?.push({
        [key]: key === "bucket" ? row.bucket : Number(row.bucket),
        n: row.n,
      });
    }
    for (const [kind, items] of Object.entries(timeSeries)) {
      const key =
        kind === "submissions_by_hour_of_day"
          ? "hour"
          : kind === "submissions_by_day_of_week"
            ? "dow"
            : "bucket";
      items.sort((a, b) =>
        key === "bucket"
          ? String(a[key]).localeCompare(String(b[key]))
          : Number(a[key]) - Number(b[key]),
      );
    }
    const time = timeRows.rows.find((row) => row.application_id === id);
    const result: Record<string, unknown> = {
      application: {
        id,
        name: application.name,
        granted_role_name: roleRows.rows.find((row) => row.application_id === id)?.name ?? null,
        capacity: application.capacity,
      },
      counts_by_status: statuses,
      internal_decisions_by_wave: waves,
      draft_count: drafts,
      overview: overviewOf(
        statuses,
        funnelRows.rows.find((row) => row.application_id === id),
        time,
      ),
      time_series: timeSeries,
      time_to_confirm_hours: timeToConfirmSummary(time),
      shirt_sizes_confirmed: shirtRows.rows
        .filter((row) => row.application_id === id)
        .map(({ application_id: _, ...row }) => row),
      food_intolerances_confirmed: foodRows.rows
        .filter((row) => row.application_id === id)
        .map(({ application_id: _, ...row }) => row),
      field_distributions: distributions[index] ?? [],
    };
    if (allowedPanels) filterStatisticsPanels(result, allowedPanels);
    return result;
  });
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

  const [buckets] = await distributionBucketsMany([
    {
      application: applicationId,
      key: def.key,
      kind: def.kind,
      statistics: def.statistics,
      participantFilter,
    },
  ]);
  return {
    field,
    buckets: finishDistribution(buckets ?? [], def.kind, def.options ?? [], def.statistics),
  };
}

/**
 * H27: the dashboard is driven by the form definition, not a hand-maintained
 * list of demographic fields.
 */
interface DistributionScope {
  applicationId: number;
  template: TemplateField[];
  allowedPanels?: Set<string>;
  participantFilter: StatisticsParticipantFilter;
}

async function reportableFieldDistributionsMany(scopes: DistributionScope[]) {
  const fields = scopes.flatMap((scope, scopeIndex) =>
    scope.template
      .filter(
        (field) =>
          field.statistics?.enabled === true &&
          (!scope.allowedPanels || scope.allowedPanels.has(fieldPanelKey(field.key))),
      )
      .map((field) => ({ scopeIndex, scope, field })),
  );
  const result = scopes.map(
    () =>
      [] as Array<{
        field: {
          key: string;
          kind: string;
          label: TemplateField["label"];
          options: NonNullable<TemplateField["options"]>;
          statistics: StatisticsConfig | null;
        };
        buckets: Array<{ value: string; n: number }>;
      }>,
  );
  const distributions = await distributionBucketsMany(
    fields.map(({ scope, field }) => ({
      application: scope.applicationId,
      key: field.key,
      kind: field.kind,
      statistics: field.statistics,
      participantFilter: scope.participantFilter,
    })),
  );
  fields.forEach(({ scopeIndex, field }, index) => {
    result[scopeIndex]?.push({
      field: {
        key: field.key,
        kind: field.kind,
        label: field.label,
        options: field.options ?? [],
        statistics: field.statistics ?? null,
      },
      buckets: finishDistribution(
        distributions[index] ?? [],
        field.kind,
        field.options ?? [],
        field.statistics,
      ),
    });
  });
  return result;
}

type DistributionClass =
  | "age"
  | "study_level"
  | "number_aggregate"
  | "multiselect"
  | "university"
  | "degree"
  | "city"
  | "checkbox"
  | "generic";

interface DistributionRequest {
  application: number;
  key: string;
  kind: string;
  statistics: StatisticsConfig | undefined;
  participantFilter: StatisticsParticipantFilter;
}

function distributionClass(
  kind: string,
  statistics: StatisticsConfig | undefined,
): DistributionClass {
  if (statistics?.transformation === "age") return "age";
  if (statistics?.transformation === "study_level") return "study_level";
  if (
    kind === "number" &&
    (statistics?.aggregation === "sum" || statistics?.aggregation === "average")
  ) {
    return "number_aggregate";
  }
  if (
    kind === "multiselect" ||
    kind === "university" ||
    kind === "degree" ||
    kind === "city" ||
    kind === "checkbox"
  ) {
    return kind;
  }
  return "generic";
}

// The status predicate travels as data so every field shares one scan of the
// responses; an empty string means "any submitted (non-draft) response".
function participantStatuses(filter: StatisticsParticipantFilter): string {
  if (filter === "confirmed") return "confirmed";
  if (filter === "submitted" || filter.length === 0) return "";
  return filter.join(",");
}

/**
 * One query resolves every requested field: the fields form a relation joined
 * once to the responses, then each distribution kind aggregates its slice.
 * The number of statements is constant regardless of how many fields are
 * enabled (H27).
 */
async function distributionBucketsMany(
  requests: DistributionRequest[],
): Promise<Array<Array<{ value: string; n: number }>>> {
  if (requests.length === 0) return [];
  const { rows } = await pool.query<{ idx: number; value: string; n: string }>(
    `WITH fields AS (
       SELECT * FROM unnest($1::int[], $2::int[], $3::text[], $4::text[], $5::text[], $6::text[], $7::int[])
         AS f(idx, application_id, key, class, aggregation, statuses, program_years)
     ), answers AS (
       SELECT f.idx, f.class, f.aggregation, f.program_years,
              r.responses -> f.key AS raw, r.responses ->> f.key AS txt,
              (r.responses ? f.key) AS present
         FROM fields f
         JOIN application_responses r ON r.application_id = f.application_id
         JOIN users u ON u.id = r.user_id
        WHERE (CASE WHEN f.statuses = '' THEN r.status::text <> 'draft'
                    ELSE r.status::text = ANY(string_to_array(f.statuses, ',')) END)
          AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     ), event_dates AS (
       SELECT COALESCE(
                (ec.event_starts_at AT TIME ZONE ec.timezone)::date,
                (ec.hacking_starts_at AT TIME ZONE ec.timezone)::date,
                CURRENT_DATE
              ) AS event_date,
              extract(
                year FROM COALESCE(ec.event_starts_at, ec.hacking_starts_at, CURRENT_TIMESTAMP)
                AT TIME ZONE ec.timezone
              )::int AS event_year
         FROM event_config ec WHERE ec.id = 1
     )
     SELECT idx, value, n, o1, o2 FROM (
       SELECT a.idx, elem AS value, count(*)::numeric AS n, -count(*)::numeric AS o1, elem AS o2
         FROM answers a
         CROSS JOIN LATERAL jsonb_array_elements_text(
                CASE WHEN jsonb_typeof(a.raw) = 'array' THEN a.raw ELSE '[]'::jsonb END) AS elem
        WHERE a.class = 'multiselect'
        GROUP BY a.idx, elem
       UNION ALL
       SELECT a.idx, COALESCE(un.name, a.txt), count(*)::numeric, -count(*)::numeric, COALESCE(un.name, a.txt)
         FROM answers a
         LEFT JOIN universities un ON un.id = CASE WHEN a.txt ~ '^[0-9]+$' THEN a.txt::integer END
        WHERE a.class = 'university' AND a.present
        GROUP BY a.idx, COALESCE(un.name, a.txt)
       UNION ALL
       SELECT a.idx, COALESCE(un.name, a.txt), count(*)::numeric, -count(*)::numeric, COALESCE(un.name, a.txt)
         FROM answers a
         LEFT JOIN university_degrees un ON un.id = CASE WHEN a.txt ~ '^[0-9]+$' THEN a.txt::integer END
        WHERE a.class = 'degree' AND a.present
        GROUP BY a.idx, COALESCE(un.name, a.txt)
       UNION ALL
       SELECT a.idx, city.value, count(*)::numeric, -count(*)::numeric, city.value
         FROM answers a
         CROSS JOIN LATERAL (SELECT concat_ws(', ',
                NULLIF(btrim(a.raw ->> 'city'), ''),
                NULLIF(btrim(a.raw ->> 'province'), ''),
                NULLIF(btrim(a.raw ->> 'country'), '')) AS value) city
        WHERE a.class = 'city' AND jsonb_typeof(a.raw) = 'object'
          AND btrim(COALESCE(a.raw ->> 'city', '')) <> ''
        GROUP BY a.idx, city.value
       UNION ALL
       SELECT c.idx, c.value, count(*)::numeric, (CASE c.value WHEN 'true' THEN 0 ELSE 1 END)::numeric, NULL
         FROM (SELECT a.idx, CASE WHEN a.txt = 'true' THEN 'true' ELSE 'false' END AS value
                 FROM answers a WHERE a.class = 'checkbox') c
        GROUP BY c.idx, c.value
       UNION ALL
       SELECT a.idx, a.txt, count(*)::numeric, -count(*)::numeric, a.txt
         FROM answers a
        WHERE a.class = 'generic' AND a.present AND a.txt IS NOT NULL AND a.txt <> ''
        GROUP BY a.idx, a.txt
       UNION ALL
       SELECT a.idx, age.value::text, count(*)::numeric, age.value::numeric, NULL
         FROM answers a
         CROSS JOIN event_dates d
         CROSS JOIN LATERAL (SELECT CASE
                WHEN a.txt ~ '^\\d{4}$' THEN extract(year FROM d.event_date)::int - a.txt::int
                ELSE extract(year FROM age(d.event_date, a.txt::date))::int
              END AS value) age
        WHERE a.class = 'age' AND (a.txt ~ '^\\d{4}$' OR a.txt ~ '^\\d{4}-\\d{2}-\\d{2}$')
        GROUP BY a.idx, age.value
       UNION ALL
       SELECT s.idx, s.value, count(*)::numeric,
              (CASE s.value WHEN 'final_year' THEN 0 WHEN 'year_3' THEN 1 WHEN 'year_2' THEN 2
                            WHEN 'year_1' THEN 3 ELSE 4 END)::numeric, NULL
         FROM (
           SELECT a.idx, CASE
                    WHEN a.txt::int - d.event_year = 0 THEN 'final_year'
                    WHEN a.txt::int - d.event_year BETWEEN 1 AND a.program_years - 2
                      THEN 'year_' || (a.program_years - (a.txt::int - d.event_year))::text
                    WHEN a.txt::int - d.event_year = a.program_years - 1 THEN 'year_1'
                    ELSE 'other'
                  END AS value
             FROM answers a CROSS JOIN event_dates d
            WHERE a.class = 'study_level' AND a.txt ~ '^\\d{4}$'
         ) s
        GROUP BY s.idx, s.value
       UNION ALL
       SELECT a.idx, CASE WHEN a.aggregation = 'sum' THEN 'total' ELSE 'average' END,
              CASE WHEN a.aggregation = 'sum' THEN SUM(a.txt::numeric) ELSE AVG(a.txt::numeric) END,
              0, NULL
         FROM answers a
        WHERE a.class = 'number_aggregate' AND a.txt ~ '^[-+]?[0-9]+(\\.[0-9]+)?$'
        GROUP BY a.idx, a.aggregation
     ) distributions
     ORDER BY idx, o1, o2`,
    [
      requests.map((_, index) => index),
      requests.map((request) => request.application),
      requests.map((request) => request.key),
      requests.map((request) => distributionClass(request.kind, request.statistics)),
      requests.map((request) => request.statistics?.aggregation ?? ""),
      requests.map((request) => participantStatuses(request.participantFilter)),
      requests.map((request) => request.statistics?.program_years ?? 4),
    ],
  );
  const grouped = requests.map(() => [] as Array<{ value: string; n: number }>);
  for (const row of rows) grouped[row.idx]?.push({ value: row.value, n: Number(row.n) });
  return grouped;
}

function finishDistribution(
  rows: Array<{ value: string; n: number }>,
  kind: string,
  options: Array<{ value: string }>,
  statistics?: StatisticsConfig,
): Array<{ value: string; n: number }> {
  if (
    statistics?.transformation === "age" ||
    statistics?.transformation === "study_level" ||
    (kind === "number" &&
      (statistics?.aggregation === "sum" || statistics?.aggregation === "average"))
  ) {
    return rows.map((row) => ({ value: String(row.value), n: Number(row.n) }));
  }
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
