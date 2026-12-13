import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { StatisticsParticipantStatus } from "@hackos/shared/statistics";
import { pool, type Queryable } from "../../db/pool.js";
import { type AuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { CSV_BOM, csvCell } from "../../lib/csv.js";
import { ForbiddenError } from "../../lib/errors.js";
import type { StatisticsConfig } from "../applications/schemas.js";
import type { ApplicationRow } from "../applications/service.js";
import {
  applicationStatsMany,
  fieldPanelKey,
  participantStatusCondition,
  resolveStatisticsPanelDecisions,
  type StatisticsParticipantFilter,
  statisticsPanelKeys,
} from "../applications/stats.js";
import {
  isCompatibleStatisticsPanel,
  panelDefinition,
  ROLE_SCOPE_PANEL_KEYS,
  STATISTICS_PANEL_CATALOG,
  type StatisticsPanelDefinition,
  type StatisticsScopeKind,
} from "./catalog.js";

export interface StatisticsScope {
  key: string;
  kind: StatisticsScopeKind;
  id: number;
  name: string;
  panelKeys: string[];
}

interface InternalScope extends StatisticsScope {
  application?: ApplicationRow;
}

export interface StatisticsQuery {
  scopes: string[];
  panelKeys?: string[];
  participantFilter?: StatisticsParticipantFilter;
  participantFilters?: Record<string, StatisticsParticipantStatus[]>;
}

/**
 * The generic statistics resource key is intentionally explicit. It is used
 * by the API, UI preferences, and exports, which prevents a panel permission
 * from accidentally becoming a permission for an entire application.
 */
export function parseStatisticsScopeKey(key: string): {
  kind: StatisticsScopeKind;
  id: number;
} | null {
  const match = /^(application|role):(\d+)$/.exec(key);
  if (!match) return null;
  return { kind: match[1] as StatisticsScopeKind, id: Number(match[2]) };
}

export function statisticsScopeKey(kind: StatisticsScopeKind, id: number): string {
  return `${kind}:${id}`;
}

/** Resolve all visible scope ACLs in one position-ordered query. */
async function statisticsPanelDecisionsByScope(
  scopeKeys: string[],
  userId: number,
  db: Queryable = pool,
): Promise<Map<string, Map<string, "allow" | "deny">>> {
  if (scopeKeys.length === 0) return new Map();
  const { rows } = await db.query(
    `SELECT a.scope_key, a.panel_key, a.state, r.position
       FROM statistics_scope_panel_role_access a
       JOIN user_roles ur ON ur.role_id = a.role_id AND ur.user_id = $2
        AND (ur.event_key IS NULL OR ur.event_key = current_edition())
       JOIN roles r ON r.id = ur.role_id AND r.deleted_at IS NULL
      WHERE a.scope_key = ANY($1::text[]) AND a.state <> 'inherit'
      ORDER BY a.scope_key, a.panel_key, r.position DESC`,
    [scopeKeys, userId],
  );
  const byScope = new Map<
    string,
    Array<{ panelKey: string; rolePosition: number; state: "allow" | "deny" }>
  >();
  for (const row of rows as Array<{
    scope_key: string;
    panel_key: string;
    state: "allow" | "deny";
    position: number;
  }>) {
    const decisions = byScope.get(row.scope_key) ?? [];
    decisions.push({
      panelKey: row.panel_key,
      rolePosition: Number(row.position),
      state: row.state,
    });
    byScope.set(row.scope_key, decisions);
  }
  return new Map(
    [...byScope.entries()].map(([scopeKey, decisions]) => [
      scopeKey,
      resolveStatisticsPanelDecisions(decisions),
    ]),
  );
}

/**
 * List only scopes that the caller can query. Managers see the full catalog;
 * general readers inherit non-denied application/role panels; panel-only
 * readers see precisely the scopes with an explicit allow.
 */
export async function accessibleStatisticsScopes(
  userId: number,
  context: AuthorizationContext,
): Promise<InternalScope[]> {
  const manages = await userHasCapability(context, CAPABILITIES.STATISTICS_MANAGE);
  const generalAccess = await userHasCapability(context, CAPABILITIES.LOGISTICS_STATS);

  const [applications, roles] = await Promise.all([
    pool.query<ApplicationRow>(
      `SELECT * FROM applications WHERE event_key = current_edition() ORDER BY id`,
    ),
    pool.query<{ id: number; name: string }>(
      `SELECT id, name FROM roles
      WHERE deleted_at IS NULL
      ORDER BY position DESC, id`,
    ),
  ]);
  const decisionsByScope = manages
    ? new Map<string, Map<string, "allow" | "deny">>()
    : await statisticsPanelDecisionsByScope(
        [
          ...applications.rows.map((application) =>
            statisticsScopeKey("application", application.id),
          ),
          ...roles.rows.map((role) => statisticsScopeKey("role", role.id)),
        ],
        userId,
      );
  const panelKeysFor = (scopeKey: string, available: Set<string>) =>
    new Set(
      [...available].filter((panelKey) => {
        const explicit = decisionsByScope.get(scopeKey)?.get(panelKey);
        return explicit ? explicit === "allow" : generalAccess;
      }),
    );
  const applicationScopes = applications.rows.map((application) => {
    const availablePanelKeys = statisticsPanelKeys(application.template);
    const panelKeys = manages
      ? availablePanelKeys
      : panelKeysFor(statisticsScopeKey("application", application.id), availablePanelKeys);
    if (!manages && panelKeys.size === 0) return null;
    return {
      key: statisticsScopeKey("application", application.id),
      kind: "application" as const,
      id: application.id,
      name: application.name,
      panelKeys: [...panelKeys],
      application,
    } satisfies InternalScope;
  });
  const roleScopes = roles.rows.map((role) => {
    const availablePanelKeys = new Set<string>(ROLE_SCOPE_PANEL_KEYS);
    const panelKeys = manages
      ? availablePanelKeys
      : panelKeysFor(statisticsScopeKey("role", role.id), availablePanelKeys);
    if (!manages && panelKeys.size === 0) return null;
    return {
      key: statisticsScopeKey("role", role.id),
      kind: "role" as const,
      id: role.id,
      name: role.name,
      panelKeys: [...panelKeys],
    } satisfies InternalScope;
  });

  return [...applicationScopes, ...roleScopes].filter((scope) => scope !== null) as InternalScope[];
}

export function publicStatisticsScope(scope: StatisticsScope): StatisticsScope {
  return {
    key: scope.key,
    kind: scope.kind,
    id: scope.id,
    name: scope.name,
    panelKeys: [...scope.panelKeys],
  };
}

function sumRows(rows: Array<{ value: string; n: number }>): Array<{ value: string; n: number }> {
  const totals = new Map<string, number>();
  for (const row of rows)
    totals.set(String(row.value), (totals.get(String(row.value)) ?? 0) + Number(row.n));
  return [...totals.entries()].map(([value, n]) => ({ value, n }));
}

function mergeBucketRows(
  left: Array<{ value: string; n: number }> | undefined,
  right: Array<{ value: string; n: number }> | undefined,
): Array<{ value: string; n: number }> {
  return sumRows([...(left ?? []), ...(right ?? [])]);
}

function mergeNamedRows<T extends { n: number }>(
  left: T[] | undefined,
  right: T[] | undefined,
  keyOf: (row: T) => string,
): T[] {
  const byKey = new Map<string, T>();
  for (const row of [...(left ?? []), ...(right ?? [])]) {
    const key = keyOf(row);
    const previous = byKey.get(key);
    byKey.set(key, previous ? { ...previous, n: Number(previous.n) + Number(row.n) } : row);
  }
  return [...byKey.values()];
}

export function compareSeriesKeys(left: string, right: string): number {
  const leftNumber = Number(left);
  const rightNumber = Number(right);
  if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) return leftNumber - rightNumber;
  return left.localeCompare(right);
}

function sumSeriesRow(
  previous: Record<string, unknown> | undefined,
  row: Record<string, unknown>,
): Record<string, unknown> {
  return previous ? { ...previous, n: Number(previous.n ?? 0) + Number(row.n ?? 0) } : row;
}

function mergeSeries(
  left: Array<Record<string, unknown>> | undefined,
  right: Array<Record<string, unknown>> | undefined,
  keyOf: (row: Record<string, unknown>) => string,
): Array<Record<string, unknown>> {
  const byKey = new Map<string, Record<string, unknown>>();
  for (const row of [...(left ?? []), ...(right ?? [])]) {
    const key = keyOf(row);
    byKey.set(key, sumSeriesRow(byKey.get(key), row));
  }
  return [...byKey.values()].sort((a, b) => compareSeriesKeys(keyOf(a), keyOf(b)));
}

type Snapshot = Record<string, unknown>;
type DistributionSnapshot = {
  field: Record<string, unknown>;
  buckets: Array<{ value: string; n: number }>;
};

const SUMMED_OVERVIEW_KEYS = [
  "sent",
  "confirmed",
  "rejected",
  "declined",
  "left_waitlist",
  "expired_confirmations",
  "still_able_to_confirm",
];

const TIME_SERIES_KEYS: Record<string, (row: Record<string, unknown>) => string> = {
  submissions_by_day: (row) => String(row.bucket),
  confirmations_by_day: (row) => String(row.bucket),
  submissions_by_hour_of_day: (row) => String(row.hour),
  submissions_by_day_of_week: (row) => String(row.dow),
};

function sumStatusCounts(snapshots: Snapshot[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const snapshot of snapshots) {
    const counts = (snapshot.counts_by_status as Record<string, number> | undefined) ?? {};
    for (const [status, count] of Object.entries(counts)) {
      result[status] = (result[status] ?? 0) + Number(count);
    }
  }
  return result;
}

function sumOverviewMetrics(snapshots: Snapshot[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const snapshot of snapshots) {
    const overview = (snapshot.overview as Record<string, number> | undefined) ?? {};
    for (const key of SUMMED_OVERVIEW_KEYS) {
      const value = overview[key];
      if (value !== undefined) result[key] = (result[key] ?? 0) + Number(value);
    }
  }
  return result;
}

function mergeTimeSeries(snapshots: Snapshot[]): Record<string, unknown> {
  const merged: Record<string, unknown> = {};
  for (const [key, keyOf] of Object.entries(TIME_SERIES_KEYS)) {
    const rows = mergeSeries(
      undefined,
      snapshots.flatMap(
        (snapshot) =>
          (snapshot.time_series as Record<string, Array<Record<string, unknown>>> | undefined)?.[
            key
          ] ?? [],
      ),
      keyOf,
    );
    if (rows.length > 0) merged[key] = rows;
  }
  return merged;
}

function weightedAverageConfirmationHours(snapshots: Snapshot[]): number | null {
  const values = snapshots
    .map((snapshot) => {
      const time = snapshot.time_to_confirm_hours as
        | { avg?: number | null; count?: number }
        | undefined;
      return time?.avg == null ? null : { avg: Number(time.avg), count: Number(time.count ?? 0) };
    })
    .filter((value): value is { avg: number; count: number } => value !== null);
  const weightedCount = values.reduce((total, value) => total + value.count, 0);
  if (weightedCount > 0) {
    return values.reduce((total, value) => total + value.avg * value.count, 0) / weightedCount;
  }
  if (values.length === 0) return null;
  return values.reduce((total, value) => total + value.avg, 0) / values.length;
}

// Medians cannot be combined from per-scope medians without the raw
// durations. Keep the exact value for one scope and avoid presenting an
// invented precision for an aggregate query.
function singleScopeMedianHours(snapshots: Snapshot[]): number | null {
  if (snapshots.length !== 1) return null;
  const median = (snapshots[0]?.time_to_confirm_hours as Record<string, number | null> | undefined)
    ?.median;
  return median == null ? null : median;
}

function mergeFieldDistributions(snapshots: Snapshot[]): DistributionSnapshot[] {
  const distributions = new Map<string, DistributionSnapshot>();
  for (const snapshot of snapshots) {
    const fromSnapshot = (snapshot.field_distributions as DistributionSnapshot[] | undefined) ?? [];
    for (const distribution of fromSnapshot) {
      const key = String(distribution.field.key).toLowerCase();
      const previous = distributions.get(key);
      distributions.set(key, {
        field: previous?.field ?? distribution.field,
        buckets: mergeBucketRows(previous?.buckets, distribution.buckets),
      });
    }
  }
  return [...distributions.values()];
}

function submittedCount(counts: Record<string, number>): number {
  return Object.entries(counts).reduce(
    (total, [status, count]) => total + (status === "draft" ? 0 : count),
    0,
  );
}

function buildOverview(
  snapshots: Snapshot[],
  counts: Record<string, number>,
): Record<string, unknown> {
  const metrics = sumOverviewMetrics(snapshots);
  const metric = (key: string, fallback = 0) => Number(metrics[key] ?? fallback);
  const confirmed = metric("confirmed");
  const sent = metric("sent");
  return {
    submitted: submittedCount(counts),
    confirmed,
    rejected: metric("rejected", counts.rejected),
    declined: metric("declined", counts.declined),
    left_waitlist: metric("left_waitlist"),
    expired_confirmations: metric("expired_confirmations"),
    still_able_to_confirm: metric("still_able_to_confirm"),
    confirmation_rate: sent > 0 ? confirmed / sent : null,
    average_confirmation_time_hours: weightedAverageConfirmationHours(snapshots),
  };
}

export function mergeApplicationSnapshots(snapshots: Snapshot[]): Record<string, unknown> {
  const first = snapshots[0] ?? {};
  const counts = sumStatusCounts(snapshots);
  const overview = buildOverview(snapshots, counts);
  const single = snapshots.length === 1;
  return {
    application: single ? first.application : null,
    counts_by_status: counts,
    ...(single && Array.isArray(first.internal_decisions_by_wave)
      ? { internal_decisions_by_wave: first.internal_decisions_by_wave }
      : {}),
    draft_count: snapshots.reduce(
      (total, snapshot) => total + Number(snapshot.draft_count ?? 0),
      0,
    ),
    overview,
    time_series: mergeTimeSeries(snapshots),
    time_to_confirm_hours: {
      avg: overview.average_confirmation_time_hours,
      median: singleScopeMedianHours(snapshots),
    },
    shirt_sizes_confirmed: mergeNamedRows(
      undefined,
      snapshots.flatMap(
        (snapshot) =>
          (snapshot.shirt_sizes_confirmed as Array<{ value: string; n: number }> | undefined) ?? [],
      ),
      (row) => String(row.value),
    ),
    food_intolerances_confirmed: mergeNamedRows(
      undefined,
      snapshots.flatMap(
        (snapshot) =>
          (snapshot.food_intolerances_confirmed as
            | Array<{ intolerance_id: number; label: Record<string, string>; n: number }>
            | undefined) ?? [],
      ),
      (row) => String(row.intolerance_id),
    ),
    field_distributions: mergeFieldDistributions(snapshots),
  };
}

/** Aggregate user-level logistics dimensions over all selected scopes. The
 * union removes duplicate users when a person belongs to two selected scopes,
 * and the raw user row never leaves this query. */
async function aggregateUserDistribution(
  applicationIds: number[],
  roleIds: number[],
  dimension: "shirt" | "food",
  participantFilter: StatisticsParticipantFilter = "confirmed",
  participantFilters: ReadonlyMap<number, StatisticsParticipantFilter> = new Map(),
): Promise<Array<Record<string, unknown>>> {
  const idsByFilter = new Map<string, number[]>();
  for (const applicationId of applicationIds) {
    const condition = participantStatusCondition(
      participantFilters.get(applicationId) ?? participantFilter,
    );
    idsByFilter.set(condition, [...(idsByFilter.get(condition) ?? []), applicationId]);
  }
  const queryValues: unknown[] = [];
  const applicationBranches = [...idsByFilter].map(([condition, ids]) => {
    queryValues.push(ids);
    return `SELECT DISTINCT r.user_id
         FROM application_responses r
         JOIN users u ON u.id = r.user_id
        WHERE r.application_id = ANY($${queryValues.length}::int[]) AND ${condition}
          AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false`;
  });
  queryValues.push(roleIds);
  const roleIdsParameter = queryValues.length;
  const applicationUnion = applicationBranches.length
    ? `${applicationBranches.join("\n       UNION\n       ")}\n       UNION\n       `
    : "";
  const scopeUsers = `WITH scope_users AS (
       ${applicationUnion}SELECT DISTINCT ur.user_id
         FROM user_roles ur
         JOIN users u ON u.id = ur.user_id
         JOIN roles role ON role.id = ur.role_id AND role.deleted_at IS NULL
        WHERE cardinality($${roleIdsParameter}::int[]) > 0
          AND ur.role_id = ANY($${roleIdsParameter}::int[])
          AND (ur.event_key IS NULL OR ur.event_key = current_edition())
          AND u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = false
     )`;
  if (dimension === "shirt") {
    const { rows } = await pool.query(
      `${scopeUsers}
       SELECT u.shirt_size AS value, count(*)::int AS n
         FROM scope_users su JOIN users u ON u.id = su.user_id
        WHERE u.shirt_size IS NOT NULL
        GROUP BY u.shirt_size ORDER BY n DESC, value`,
      queryValues,
    );
    return rows;
  }
  const { rows } = await pool.query(
    `${scopeUsers}
     SELECT fi.id AS intolerance_id, fi.label, count(*)::int AS n
       FROM scope_users su
       JOIN users u ON u.id = su.user_id
       JOIN LATERAL unnest(u.food_intolerances) AS uid(id) ON true
       JOIN food_intolerances fi ON fi.id = uid.id
      GROUP BY fi.id, fi.label ORDER BY n DESC, fi.id`,
    queryValues,
  );
  return rows;
}

function dynamicPanelDefinitions(
  scopes: InternalScope[],
): (typeof STATISTICS_PANEL_CATALOG)[number][] {
  const fields = new Map<string, StatisticsConfig | undefined>();
  for (const scope of scopes) {
    for (const field of scope.application?.template ?? []) {
      if (field.statistics?.enabled === true) {
        fields.set(fieldPanelKey(field.key), field.statistics);
      }
    }
  }
  return [...fields.keys()].map((key) => ({
    key,
    dataKind: "distribution" as const,
    supportedScopeKinds: ["application"] as const,
    supportsMultipleScopes: true,
    supportsAggregation: true,
  }));
}

function assertParticipantFiltersTargetSelectedApplications(
  filters: Record<string, unknown>,
  selectedScopes: InternalScope[],
): void {
  for (const scopeKey of Object.keys(filters)) {
    if (!selectedScopes.some((scope) => scope.kind === "application" && scope.key === scopeKey)) {
      throw new ForbiddenError("Participant filter requires a selected application scope");
    }
  }
}

function assertPanelAvailable(
  panelKey: string,
  definitionByKey: Map<string, StatisticsPanelDefinition>,
  selectedScopes: InternalScope[],
): void {
  const scopeKinds = selectedScopes.map((scope) => scope.kind);
  const definition = definitionByKey.get(panelKey) ?? panelDefinition(panelKey);
  if (!definition || !isCompatibleStatisticsPanel(panelKey, scopeKinds)) {
    throw new ForbiddenError("Statistics panel is not available");
  }
  if (selectedScopes.length > 1 && !definition.supportsMultipleScopes) {
    throw new ForbiddenError("Statistics panel does not support multiple scopes");
  }
  const authorizedScopeCount = selectedScopes.filter(
    (scope) =>
      definition.supportedScopeKinds.includes(scope.kind) && scope.panelKeys.includes(panelKey),
  ).length;
  // A mixed query may contain a scope that supports the panel but has an
  // explicit deny; that scope contributes nothing. A query consisting only
  // of denied scopes is still rejected, so a panel grant can never be used
  // as a probe for an unauthorized resource.
  if (authorizedScopeCount === 0) throw new ForbiddenError("Statistics panel is not available");
}

const SERIES_PANEL_KEYS: Record<string, string> = {
  submissions_by_day: "applications-over-time",
  confirmations_by_day: "confirmations-over-time",
  submissions_by_hour_of_day: "applications-by-hour",
  submissions_by_day_of_week: "applications-by-day-of-week",
};

// `applicationStats` was filtered per scope; this second pass removes
// compatible panels that the caller did not request from the merged view.
function pruneUnrequestedApplicationPanels(
  result: Record<string, unknown>,
  allowedPanelSet: Set<string>,
): void {
  const fields =
    (result.field_distributions as Array<{ field: { key: string } }> | undefined) ?? [];
  result.field_distributions = fields.filter((field) =>
    allowedPanelSet.has(fieldPanelKey(field.field.key)),
  );
  const timeSeries = result.time_series as Record<string, unknown> | undefined;
  if (!timeSeries) return;
  for (const [key, panel] of Object.entries(SERIES_PANEL_KEYS)) {
    if (!allowedPanelSet.has(panel)) delete timeSeries[key];
  }
}

function pruneUnrequestedPanels(
  result: Record<string, unknown>,
  allowedPanelSet: Set<string>,
  hasApplicationSnapshots: boolean,
): void {
  if (hasApplicationSnapshots) pruneUnrequestedApplicationPanels(result, allowedPanelSet);
  if (!allowedPanelSet.has("overview")) {
    delete result.overview;
    delete result.counts_by_status;
    delete result.internal_decisions_by_wave;
    delete result.draft_count;
    delete result.time_to_confirm_hours;
  }
  if (!allowedPanelSet.has("shirt-sizes")) delete result.shirt_sizes_confirmed;
  if (!allowedPanelSet.has("food-intolerances")) delete result.food_intolerances_confirmed;
}

const USER_DISTRIBUTION_PANELS = [
  { panel: "shirt-sizes", dimension: "shirt", resultKey: "shirt_sizes_confirmed" },
  { panel: "food-intolerances", dimension: "food", resultKey: "food_intolerances_confirmed" },
] as const;

export async function queryStatistics(
  userId: number,
  query: StatisticsQuery,
  context: AuthorizationContext,
): Promise<Record<string, unknown>> {
  const requestedScopes = [...new Set(query.scopes)];
  const allScopes = await accessibleStatisticsScopes(userId, context);
  const byKey = new Map(allScopes.map((scope) => [scope.key, scope]));
  const scopes = requestedScopes.map((key) => byKey.get(key));
  if (scopes.some((scope) => !scope)) throw new ForbiddenError("Statistics scope is not available");
  const selectedScopes = scopes as InternalScope[];
  const scopeKinds = selectedScopes.map((scope) => scope.kind);
  const requestedParticipantFilters = query.participantFilters ?? {};
  assertParticipantFiltersTargetSelectedApplications(requestedParticipantFilters, selectedScopes);
  const dynamicDefinitions = dynamicPanelDefinitions(selectedScopes);
  const definitions = [...STATISTICS_PANEL_CATALOG, ...dynamicDefinitions];
  const definitionByKey = new Map(definitions.map((definition) => [definition.key, definition]));
  const defaultPanelKeys = [...new Set(selectedScopes.flatMap((scope) => scope.panelKeys))].filter(
    (key) => isCompatibleStatisticsPanel(key, scopeKinds),
  );
  const panelKeys = query.panelKeys?.length ? query.panelKeys : defaultPanelKeys;
  for (const panelKey of new Set(panelKeys)) {
    assertPanelAvailable(panelKey, definitionByKey, selectedScopes);
  }

  const applicationScopes = selectedScopes.filter(
    (scope): scope is InternalScope & { application: ApplicationRow } =>
      scope.kind === "application" && scope.application !== undefined,
  );
  const roleScopes = selectedScopes.filter((scope) => scope.kind === "role");
  const participantFilter = query.participantFilter ?? "confirmed";
  const participantFiltersByApplication = new Map(
    applicationScopes.map(
      (scope) => [scope.id, requestedParticipantFilters[scope.key] ?? participantFilter] as const,
    ),
  );
  const snapshots = await applicationStatsMany(
    applicationScopes.map((scope) => ({
      application: scope.application,
      allowedPanels: new Set(scope.panelKeys),
      participantFilter: participantFiltersByApplication.get(scope.id) ?? participantFilter,
    })),
  );
  const result = mergeApplicationSnapshots(snapshots);

  for (const { panel, dimension, resultKey } of USER_DISTRIBUTION_PANELS) {
    if (!panelKeys.includes(panel)) continue;
    result[resultKey] = await aggregateUserDistribution(
      applicationScopes.filter((scope) => scope.panelKeys.includes(panel)).map((scope) => scope.id),
      roleScopes.filter((scope) => scope.panelKeys.includes(panel)).map((scope) => scope.id),
      dimension,
      participantFilter,
      participantFiltersByApplication,
    );
  }

  pruneUnrequestedPanels(result, new Set(panelKeys), snapshots.length > 0);

  return {
    ...result,
    selected_scopes: selectedScopes.map(publicStatisticsScope),
    panel_keys: [...new Set(panelKeys)],
    panel_catalog: definitions.filter((definition) => new Set(panelKeys).has(definition.key)),
  };
}

const CSV_SERIES_PANELS: Record<string, { panel: string; category: string }> = {
  submissions_by_day: { panel: "applications-over-time", category: "bucket" },
  confirmations_by_day: { panel: "confirmations-over-time", category: "bucket" },
  submissions_by_hour_of_day: { panel: "applications-by-hour", category: "hour" },
  submissions_by_day_of_week: { panel: "applications-by-day-of-week", category: "dow" },
};

type CsvAdd = (panel: string, category: string, count: number, percentage?: number | null) => void;

function addOverviewRows(result: Record<string, unknown>, add: CsvAdd): void {
  const overview = (result.overview as Record<string, unknown> | undefined) ?? {};
  for (const [key, value] of Object.entries(overview)) {
    if (typeof value === "number") add("overview", key, value);
  }
}

function addLogisticsRows(result: Record<string, unknown>, add: CsvAdd): void {
  const shirts =
    (result.shirt_sizes_confirmed as Array<{ value: string; n: number }> | undefined) ?? [];
  for (const row of shirts) add("shirt-sizes", row.value, row.n);
  const foods =
    (result.food_intolerances_confirmed as
      | Array<{ label: Record<string, string>; n: number }>
      | undefined) ?? [];
  for (const row of foods) add("food-intolerances", row.label.en ?? "", row.n);
}

function addTimeSeriesRows(result: Record<string, unknown>, add: CsvAdd): void {
  const series =
    (result.time_series as Record<string, Array<Record<string, unknown>>> | undefined) ?? {};
  for (const [seriesKey, rows] of Object.entries(series)) {
    const definition = CSV_SERIES_PANELS[seriesKey];
    if (!definition) continue;
    for (const row of rows) {
      add(definition.panel, String(row[definition.category] ?? ""), Number(row.n ?? 0));
    }
  }
}

function addFieldDistributionRows(result: Record<string, unknown>, add: CsvAdd): void {
  const distributions =
    (result.field_distributions as
      | Array<{
          field: { key: string; label: Record<string, string> };
          buckets: Array<{ value: string; n: number }>;
        }>
      | undefined) ?? [];
  for (const distribution of distributions) {
    const total = distribution.buckets.reduce((sum, row) => sum + row.n, 0);
    for (const row of distribution.buckets) {
      add(distribution.field.key, row.value, row.n, total > 0 ? row.n / total : null);
    }
  }
}

export async function statisticsCsv(
  userId: number,
  query: StatisticsQuery,
  context: AuthorizationContext,
): Promise<string> {
  const result = await queryStatistics(userId, query, context);
  const scopes = (result.selected_scopes as StatisticsScope[])
    .map((scope) => scope.name)
    .join(" + ");
  const lines = ["scope,panel,category,count,percentage"];
  const add: CsvAdd = (panel, category, count, percentage) =>
    lines.push(
      [
        scopes,
        panel,
        category,
        count,
        percentage == null ? "" : `${(percentage * 100).toFixed(1)}%`,
      ]
        .map(csvCell)
        .join(","),
    );
  addOverviewRows(result, add);
  addLogisticsRows(result, add);
  addTimeSeriesRows(result, add);
  addFieldDistributionRows(result, add);
  return `${CSV_BOM}${lines.join("\r\n")}\r\n`;
}
