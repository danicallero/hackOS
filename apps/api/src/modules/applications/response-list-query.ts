import { z } from "zod";
import { likeTokens, matchesAllTokens } from "../../lib/like.js";

// H13/H14: the review tables filter, sort and count in SQL so the web can page.
// Every parameter is optional and additive: a request without them behaves
// exactly as before (published mobile builds).

const csv = (values: readonly [string, ...string[]]) =>
  z
    .string()
    .optional()
    .transform((raw, ctx) => {
      if (raw === undefined || raw === "") return undefined;
      const parts = [...new Set(raw.split(",").map((part) => part.trim()))];
      if (parts.some((part) => !(values as readonly string[]).includes(part))) {
        ctx.addIssue({ code: "custom", message: `Expected a comma-separated list of ${values}` });
        return z.NEVER;
      }
      return parts;
    });

const answersParam = z
  .string()
  .optional()
  .transform((raw, ctx) => {
    if (raw === undefined || raw === "") return undefined;
    try {
      return z.record(z.string(), z.array(z.string())).parse(JSON.parse(raw));
    } catch {
      ctx.addIssue({ code: "custom", message: "answers must be a JSON object of string arrays" });
      return z.NEVER;
    }
  });

export const SORT_FIELDS = [
  "id",
  "submitted_at",
  "avg_score",
  "name",
  "review_count",
  "status",
  "decision_sent_at",
  "confirmation_expires_at",
] as const;

const RESPONSE_STATUSES = [
  "draft",
  "review",
  "waitlist",
  "waitlist_internal",
  "accepted_internal",
  "accepted",
  "confirmed",
  "rejected_internal",
  "rejected",
  "declined",
  "expired",
] as const;

const idsParam = z
  .string()
  .optional()
  .transform((raw, ctx) => {
    if (raw === undefined || raw === "") return undefined;
    const ids = raw.split(",").map(Number);
    if (ids.length > 200 || ids.some((id) => !Number.isInteger(id) || id < 1)) {
      ctx.addIssue({ code: "custom", message: "ids must be up to 200 positive integers" });
      return z.NEVER;
    }
    return ids;
  });

export const responseFilterShape = {
  ids: idsParam,
  status: z.string().optional(),
  statuses: csv(RESPONSE_STATUSES),
  search: z.string().optional(),
  include_review_notes: z.enum(["true", "false"]).optional(),
  wave: z.coerce.number().int().min(1).optional(),
  dietary: csv(["yes", "no"]),
  my_review: csv(["reviewed", "pending"]),
  answers: answersParam,
  score_op: z.enum(["gt", "lt", "eq"]).optional(),
  score: z.coerce.number().optional(),
};

export const responseSortShape = {
  sort: z.enum(SORT_FIELDS).optional(),
  dir: z.enum(["asc", "desc"]).default("asc"),
};

const filterSchema = z.object(responseFilterShape);
export type ResponseFilters = z.output<typeof filterSchema>;
export type ResponseSort = { sort?: (typeof SORT_FIELDS)[number] | undefined; dir: "asc" | "desc" };

export interface FilterContext {
  /** Placeholder for the first parameter: the application id. */
  applicationId: number;
  /** The caller; owns `my_review` and, unless `canViewAllReviews`, the notes search scope. */
  userId: number;
  canViewAllReviews: boolean;
}

/**
 * H13: a response's answer values as the review table facets them: array
 * members flatten, a location object becomes "city, province, country", blanks
 * drop, booleans and numbers become text. Returns SQL for a `text[]`-valued
 * set-returning subquery over `raw` (a jsonb expression).
 */
export function answerValuesSql(raw: string): string {
  return `(SELECT v FROM (
      SELECT CASE jsonb_typeof(e)
               WHEN 'object' THEN concat_ws(', ',
                 NULLIF(btrim(e->>'city'), ''), NULLIF(btrim(e->>'province'), ''),
                 NULLIF(btrim(e->>'country'), ''))
               ELSE e #>> '{}'
             END AS v
        FROM jsonb_array_elements(
               CASE jsonb_typeof(${raw}) WHEN 'array' THEN ${raw} ELSE jsonb_build_array(${raw}) END
             ) e
       WHERE jsonb_typeof(e) <> 'null'
    ) x WHERE v IS NOT NULL AND v <> '')`;
}

/** Facet source for one field key: a subquery of its answer values (`v`) over aliases `r`/`u`. */
export function facetValuesSql(key: string, bind: (value: unknown) => string): string {
  if (key === "food_intolerances") {
    return `(SELECT x::text AS v FROM unnest(u.food_intolerances) x)`;
  }
  if (key === "shirt_size") {
    return `(SELECT u.shirt_size AS v WHERE u.shirt_size IS NOT NULL AND u.shirt_size <> '')`;
  }
  return answerValuesSql(`COALESCE(r.responses -> ${bind(key)}::text, 'null'::jsonb)`);
}

export const SCORE_SQL = `(SELECT avg(a.score) FROM applicant_reviews a WHERE a.response_id = r.id)`;
export const REVIEW_COUNT_SQL = `(SELECT count(a.author_id)::int FROM applicant_reviews a WHERE a.response_id = r.id)`;
const NAME_SQL = `lower(COALESCE(NULLIF(concat_ws(' ', u.name, u.surname), ''), u.email))`;
const STATUS_RANK_SQL = `array_position(ARRAY[${RESPONSE_STATUSES.map((s) => `'${s}'`).join(",")}]::text[], r.status::text)`;

const SORT_SQL: Record<(typeof SORT_FIELDS)[number], string> = {
  id: "r.id",
  submitted_at: "r.submitted_at",
  avg_score: SCORE_SQL,
  name: NAME_SQL,
  review_count: REVIEW_COUNT_SQL,
  status: STATUS_RANK_SQL,
  decision_sent_at: "r.decision_sent_at",
  confirmation_expires_at: `(SELECT t.expires_at FROM email_verification_tokens t WHERE t.id = r.confirmation_token_id)`,
};

/**
 * Ordering with a unique tiebreaker. Missing values sort first ascending and
 * last descending, as the previous client-side sort did (unscored = lowest).
 */
export function orderBySql(sort: ResponseSort): string {
  if (!sort.sort || sort.sort === "id") return `r.id ${sort.dir === "desc" ? "DESC" : "ASC"}`;
  const direction = sort.dir === "desc" ? "DESC NULLS LAST" : "ASC NULLS FIRST";
  return `${SORT_SQL[sort.sort]} ${direction}, r.id ASC`;
}

const BASE_FILTERS = `u.account_state = 'active' AND u.anonymized_at IS NULL
           AND u.is_test_account = false`;

/** WHERE clause (and parameters) shared by the response list, counts and ids routes. */
export function buildResponseWhere(
  filters: ResponseFilters,
  context: FilterContext,
): { where: string; params: unknown[] } {
  const params: unknown[] = [context.applicationId];
  const bind = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const clauses = [`r.application_id = $1`];

  if (filters.ids) clauses.push(`r.id = ANY(${bind(filters.ids)}::int[])`);
  if (filters.status) clauses.push(`r.status = ${bind(filters.status)}`);
  if (filters.statuses) {
    clauses.push(`r.status::text = ANY(${bind(filters.statuses)}::text[])`);
  }
  if (filters.search) {
    const tokens = bind(likeTokens(filters.search));
    const person = matchesAllTokens("concat_ws(' ', u.name, u.surname, u.email)", tokens);
    if (filters.include_review_notes === "true") {
      const author = context.canViewAllReviews ? "" : `AND n.author_id = ${bind(context.userId)}`;
      clauses.push(
        `(${person} OR EXISTS (SELECT 1 FROM applicant_reviews n
              WHERE n.response_id = r.id ${author} AND n.notes IS NOT NULL
                AND ${matchesAllTokens("n.notes", tokens)}))`,
      );
    } else {
      clauses.push(person);
    }
  }
  if (filters.wave !== undefined) {
    clauses.push(`COALESCE(r.decision_wave, 1) = ${bind(filters.wave)}`);
  }
  if (filters.dietary && filters.dietary.length < 2) {
    const has = `(cardinality(u.food_intolerances) > 0 OR btrim(COALESCE(u.food_intolerance_notes, '')) <> '')`;
    clauses.push(filters.dietary[0] === "yes" ? has : `NOT ${has}`);
  }
  if (filters.my_review && filters.my_review.length < 2) {
    const mine = `EXISTS (SELECT 1 FROM applicant_reviews m
              WHERE m.response_id = r.id AND m.author_id = ${bind(context.userId)} AND m.score IS NOT NULL)`;
    clauses.push(filters.my_review[0] === "reviewed" ? mine : `NOT ${mine}`);
  }
  for (const [key, values] of Object.entries(filters.answers ?? {})) {
    if (values.length === 0) continue;
    clauses.push(
      `EXISTS (SELECT 1 FROM ${facetValuesSql(key, bind)} f
                WHERE f.v = ANY(${bind(values)}::text[]))`,
    );
  }
  if (filters.score_op && filters.score !== undefined) {
    const operator = { gt: ">", lt: "<", eq: "=" }[filters.score_op];
    clauses.push(`${SCORE_SQL} ${operator} ${bind(filters.score)}`);
  }
  return { where: `${BASE_FILTERS} AND ${clauses.join(" AND ")}`, params };
}
