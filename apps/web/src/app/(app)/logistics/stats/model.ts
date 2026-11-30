import type { StatisticsVisualization } from "@hackos/shared/forms";
import type { InternalDecisionWaveCount } from "@hackos/shared/statistics";
import type { PublicEvent } from "@/components/public/public-types";
import { apiErrorText } from "@/lib/api-error-text";
import type { I18nText, MessageKey, Translate } from "@/lib/i18n";

export const DATA_PHASES = ["before", "during", "after"] as const;
export type DataPhase = (typeof DATA_PHASES)[number];

export const FRESHNESS_KINDS = ["actual", "estimated", "provisional", "incomplete"] as const;
export type FreshnessKind = (typeof FRESHNESS_KINDS)[number];

export const FRESHNESS_LABEL_KEYS: Record<FreshnessKind, MessageKey> = {
  actual: "dataFreshnessActual",
  estimated: "dataFreshnessEstimated",
  provisional: "dataFreshnessProvisional",
  incomplete: "dataFreshnessIncomplete",
};

/**
 * Select the operational dashboard without hiding the other phases. The event
 * configuration remains the source of truth; this does not invent a second
 * event lifecycle or change any statistical formula.
 */
export function defaultDataPhase(event: PublicEvent | null, now = Date.now()): DataPhase {
  if (!event) return "before";
  const startsAt = event.hackingStartsAt ? Date.parse(event.hackingStartsAt) : null;
  const endsAt = event.judgingEndsAt
    ? Date.parse(event.judgingEndsAt)
    : event.hackingEndsAt
      ? Date.parse(event.hackingEndsAt)
      : null;

  if (startsAt !== null && now < startsAt) return "before";
  if (endsAt !== null && now >= endsAt) return "after";
  return startsAt !== null || endsAt !== null ? "during" : "before";
}

/** Localize an application status code to its display label. */
export function applicationStatusLabel(status: string, t: Translate): string {
  const key: Record<string, MessageKey> = {
    draft: "dataStatusDraft",
    review: "dataStatusReview",
    waitlist: "waitlist",
    waitlist_internal: "waitlistUnsentStatus",
    accepted_internal: "acceptedUnsentStatus",
    rejected_internal: "rejectedUnsentStatus",
    accepted: "dataStatusAccepted",
    rejected: "dataStatusRejected",
    confirmed: "confirmed",
    declined: "declined",
    expired: "dataStatusExpired",
  };
  return t(key[status] ?? "dataStatusOther");
}

/** Turn an unknown thrown value into a message, preferring ApiError copy. */
export function errorMessage(err: unknown, t: Translate, fallback: string): string {
  return apiErrorText(err, t, fallback);
}

/** Use one normalized query for both the visible dataset and its export. */
export function normalizedFilters(
  filters: Record<string, string | number | null | undefined>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(filters)
      .filter(
        (entry): entry is [string, string | number] => entry[1] !== null && entry[1] !== undefined,
      )
      .map(([key, value]) => [key, String(value)])
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

export function exportUrl(
  path: string,
  filters: Record<string, string | number | null | undefined>,
): string {
  const params = new URLSearchParams(normalizedFilters(filters));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export interface StatisticsScope {
  key: string;
  kind: "application" | "role";
  id: number;
  name: string;
  panelKeys: string[];
}

export interface StatisticsScopesResponse {
  scopes: StatisticsScope[];
}

export interface ApplicationStats {
  application?: {
    id: number | null;
    name: string;
    granted_role_name: string | null;
    capacity: number | null;
  } | null;
  selected_scopes?: StatisticsScope[];
  panel_keys?: string[];
  overview?: {
    submitted: number;
    confirmed: number;
    rejected: number;
    declined: number;
    left_waitlist: number;
    expired_confirmations: number;
    still_able_to_confirm: number;
    confirmation_rate: number | null;
    average_confirmation_time_hours: number | null;
  };
  counts_by_status?: Record<string, number>;
  internal_decisions_by_wave?: InternalDecisionWaveCount[];
  time_series?: {
    submissions_by_day: Array<{ bucket: string; n: number }>;
    confirmations_by_day: Array<{ bucket: string; n: number }>;
    submissions_by_hour_of_day: Array<{ hour: number; n: number }>;
    submissions_by_day_of_week: Array<{ dow: number; n: number }>;
  };
  time_to_confirm_hours?: { avg: number | null; median: number | null; count?: number };
  shirt_sizes_confirmed?: Array<{ value: string; n: number }>;
  food_intolerances_confirmed?: Array<{
    intolerance_id: number;
    label: I18nText;
    n: number;
  }>;
  field_distributions?: Array<{
    field: {
      key: string;
      kind: string;
      label: I18nText;
      options: Array<{ value: string; label: I18nText }>;
      statistics?: {
        label?: I18nText;
        visualization?: StatisticsVisualization;
        aggregation?: "count" | "sum" | "average";
        transformation?: "none" | "age" | "study_level";
      } | null;
    };
    buckets: Array<{ value: string; n: number }>;
  }>;
}
