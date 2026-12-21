import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Question } from "@hackos/shared/questions";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { type AuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { toCsv } from "../../lib/csv.js";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "../../lib/errors.js";
import { likeTokens, matchesAllTokens } from "../../lib/like.js";
import { type OptionalPage, pageClause } from "../../lib/pagination.js";
import { RESOLVED_PANEL_SQL } from "./criteria-merge.js";
import { assertQueueEntryScope } from "./fixture-scope.js";
import { QUEUE_GROUP_LABEL_JOIN, QUEUE_GROUP_LABEL_SQL } from "./groups.js";
import { notifyTeamMessage } from "./notify.js";
import type { ReviewSortKey } from "./schemas.js";

/**
 * H46 + confidentiality requirement: the reviews overview is NOT "anyone with
 * an export capability sees everything". Two strictly separate audiences:
 *  - admin (QUEUE_ADMIN): sees every review in the caller's fixture boundary;
 *    real admins see the real event graph and synthetic operators see only
 *    the marked review graph.
 *  - sponsor rep: sees ONLY their own enterprise's challenges — even with no
 *    challengeId filter, the query is always scoped to their own challenges,
 *    and an explicit filter for a challenge they don't own 403s. There is no
 *    "sees everything but can't export" middle tier.
 * Anyone else (judges, participants) is forbidden — this page is a
 * staff/sponsor tool, not part of the judging UI itself.
 */
export interface ReviewScope {
  actorId: number;
  isAdmin: boolean;
  /** Sponsor's own challenge ids. Irrelevant when isAdmin. */
  ownChallengeIds: number[];
  /** Synthetic callers may only see and mutate the marked review graph. */
  fixtureMarker: boolean;
}

const reviewScopeByContext = new WeakMap<AuthorizationContext, Promise<ReviewScope>>();
const verifiedEntriesByScope = new WeakMap<ReviewScope, Set<number>>();

/**
 * Resolved once per request authorization context: guards and handler on the
 * same request share one scope instead of re-reading capabilities, the actor
 * marker and the sponsor's challenges (request-scoped, never cross-request).
 */
export function resolveReviewScope(context: AuthorizationContext): Promise<ReviewScope> {
  let scope = reviewScopeByContext.get(context);
  if (!scope) {
    scope = loadReviewScope(context);
    reviewScopeByContext.set(context, scope);
  }
  return scope;
}

/**
 * Challenges authored by any sponsor of the same enterprise as `userId`
 * (a sponsor's "own" challenges). Shared with the help desk (H65).
 */
export async function sponsorChallengeIds(
  db: Queryable,
  userId: number,
  fixtureMarker = false,
): Promise<number[]> {
  const { rows } = await db.query<{ id: number }>(
    `SELECT DISTINCT c.id
       FROM challenges c
       JOIN sponsors author ON author.id = c.author
       JOIN sponsors mine ON mine.enterprise_id = author.enterprise_id
      WHERE mine.user_id = $1 AND c.is_test_account = $2`,
    [userId, fixtureMarker],
  );
  return rows.map((r) => Number(r.id));
}

/** User ids of every sponsor entitled to `challengeId` (same enterprise as its author). */
export async function challengeSponsorUserIds(
  db: Queryable,
  challengeId: number,
): Promise<number[]> {
  const { rows } = await db.query<{ user_id: number }>(
    `SELECT DISTINCT mine.user_id
       FROM challenges c
       JOIN sponsors author ON author.id = c.author
       JOIN sponsors mine ON mine.enterprise_id = author.enterprise_id
      WHERE c.id = $1 AND c.is_test_account = false`,
    [challengeId],
  );
  return rows.map((r) => Number(r.user_id));
}

async function loadReviewScope(context: AuthorizationContext): Promise<ReviewScope> {
  const userId = context.userId;
  if (userId == null) throw new UnauthorizedError();
  const [fixtureMarker, isAdmin] = await Promise.all([
    context.actorIsSyntheticOperator,
    userHasCapability(context, CAPABILITIES.QUEUE_ADMIN),
  ]);
  if (isAdmin) {
    return { actorId: userId, isAdmin: true, ownChallengeIds: [], fixtureMarker };
  }

  const [sponsor, challenges] = await Promise.all([
    pool.query(`SELECT 1 FROM sponsors WHERE user_id = $1 LIMIT 1`, [userId]),
    sponsorChallengeIds(pool, userId, fixtureMarker),
  ]);
  if ((sponsor.rowCount ?? 0) === 0) throw new ForbiddenError("Not allowed to view reviews");
  return {
    actorId: userId,
    isAdmin: false,
    ownChallengeIds: challenges,
    fixtureMarker,
  };
}

/**
 * Record that this request already ran the entry's fixture-graph assertion for
 * this scope (the route guard), so `assertEntryInScope` does not repeat it.
 */
export function markEntryScopeVerified(scope: ReviewScope, entryId: number): void {
  let verified = verifiedEntriesByScope.get(scope);
  if (!verified) {
    verified = new Set();
    verifiedEntriesByScope.set(scope, verified);
  }
  verified.add(entryId);
}

export interface ReviewFilters {
  challengeId?: number;
  roomId?: number;
  queueGroupId?: number;
  judgeId?: number;
  status?: "draft" | "submitted" | "none";
  q?: string;
  /** `key:asc|desc` terms joined by commas, validated by the route schema. */
  sort?: string;
}

/** null = no challenge restriction (admin, unfiltered). Never null for a sponsor. */
function resolveChallengeFilter(
  scope: ReviewScope,
  requestedChallengeId?: number,
): number[] | null {
  if (scope.isAdmin) return requestedChallengeId != null ? [requestedChallengeId] : null;
  if (requestedChallengeId != null) {
    if (!scope.ownChallengeIds.includes(requestedChallengeId)) {
      throw new ForbiddenError("Not allowed to view this challenge's reviews", {
        challengeId: requestedChallengeId,
      });
    }
    return [requestedChallengeId];
  }
  return scope.ownChallengeIds;
}

export interface ReviewRow {
  entryId: number;
  challengeId: number;
  /** The queue group's display name, not an individual challenge title. */
  challengeTitle: string;
  appliedChallenges: Array<{ id: number; title: string }>;
  repoId: number;
  repoName: string;
  roomId: number | null;
  roomName: string | null;
  status: "draft" | "submitted" | null;
  nota: number | null;
  judges: string[];
  updatedAt: string | null;
}

/** All non-canceled challenge applications in this project's queue group. */
function appliedChallengesSql(fixtureMarkerParam: number): string {
  return `COALESCE(
    (SELECT jsonb_agg(
              jsonb_build_object('id', applied.id, 'title', applied.title)
              ORDER BY applied.title, applied.id
            )
       FROM (
         SELECT DISTINCT applied_challenge.id, applied_challenge.title
           FROM queue_entries applied_entry
           JOIN queue_group_challenges applied_qgc
             ON applied_qgc.challenge_id = applied_entry.challenge_id
            AND applied_qgc.queue_group_id = qgc_label.queue_group_id
           JOIN challenges applied_challenge
             ON applied_challenge.id = applied_entry.challenge_id
            AND applied_challenge.is_test_account = $${fixtureMarkerParam}
          WHERE applied_entry.repo_id = qe.repo_id
            AND applied_entry.status NOT IN ('cancelled', 'disqualified')
       ) applied
    ), '[]'::jsonb)`;
}

/** Lowercased text sorts like the screen's previous in-browser comparison; nulls rank lowest. */
const REVIEW_SORT_SQL: Record<ReviewSortKey, string> = {
  challenge: "lower(filtered.challenge_title)",
  room: "lower(filtered.room_name)",
  project: "lower(filtered.repo_name)",
  status: "filtered.status",
  nota: "filtered.nota_value",
};

/** `nota:desc,room:asc` → ORDER BY terms; the default order stays as the final tiebreaker. */
function reviewOrderBy(sort: string | undefined): string {
  const terms = (sort ?? "").split(",").flatMap((part) => {
    const [key, dir] = part.split(":") as [ReviewSortKey, "asc" | "desc"];
    const expression = REVIEW_SORT_SQL[key];
    if (!expression) return [];
    return [`${expression} ${dir === "desc" ? "DESC NULLS LAST" : "ASC NULLS FIRST"}`];
  });
  return [...terms, "filtered.challenge_title", "filtered.repo_name", "filtered.entry_id"].join(
    ", ",
  );
}

/** The first numeric question of the resolved panel decides the nota (shared/questions). */
export const NOTA_SQL = `(
  SELECT CASE WHEN jsonb_typeof(listed.scores -> (q.elem ->> 'key')) = 'number'
              THEN (listed.scores ->> (q.elem ->> 'key'))::numeric END
    FROM jsonb_array_elements(
           CASE WHEN jsonb_typeof(listed.judging_panel_criteria) = 'array'
                THEN listed.judging_panel_criteria ELSE '[]'::jsonb END
         ) WITH ORDINALITY q(elem, ord)
   WHERE q.elem ->> 'kind' IN ('scale', 'integer', 'float')
   ORDER BY q.ord
   LIMIT 1
)`;

/**
 * One row per project and queue group, already inside the caller's scope.
 * `challengeId` and `roomId` narrow the entries before the best review is
 * picked; everything else filters the row the screen actually shows.
 */
function reviewListedCte(
  scope: ReviewScope,
  filters: Pick<ReviewFilters, "challengeId" | "roomId" | "queueGroupId"> & {
    /** Narrows the entries to these projects (the projects table's current page). */
    repoIds?: number[];
  },
  params: unknown[],
): string | null {
  const challengeIds = resolveChallengeFilter(scope, filters.challengeId);
  if (challengeIds !== null && challengeIds.length === 0) return null;

  const conditions: string[] = [
    "c.is_test_account = $1",
    "r.is_test_account = $1",
    "qe.event_key = current_edition()",
  ];
  if (challengeIds !== null) {
    params.push(challengeIds);
    conditions.push(`EXISTS (
      SELECT 1
        FROM queue_entries filter_entry
        JOIN queue_group_challenges filter_qgc
          ON filter_qgc.challenge_id = filter_entry.challenge_id
         AND filter_qgc.queue_group_id = qgc_label.queue_group_id
       WHERE filter_entry.repo_id = qe.repo_id
         AND filter_entry.status NOT IN ('cancelled', 'disqualified')
         AND filter_entry.challenge_id = ANY($${params.length}::int[])
    )`);
  }
  if (filters.repoIds) {
    params.push(filters.repoIds);
    conditions.push(`qe.repo_id = ANY($${params.length}::int[])`);
  }
  if (filters.roomId != null) {
    params.push(filters.roomId);
    conditions.push(`qe.assigned_room_id = $${params.length}`);
  }
  if (filters.queueGroupId != null) {
    params.push(filters.queueGroupId);
    conditions.push(`qgc_label.queue_group_id = $${params.length}`);
  }

  return `listed AS MATERIALIZED (
       SELECT DISTINCT ON (qe.repo_id, qgc_label.queue_group_id)
              qe.id AS entry_id, qe.challenge_id, ${QUEUE_GROUP_LABEL_SQL} AS challenge_title,
              qgc_label.queue_group_id,
              ${appliedChallengesSql(1)} AS applied_challenges,
              ${RESOLVED_PANEL_SQL} AS judging_panel_criteria,
              qe.repo_id, r.name AS repo_name,
              qe.assigned_room_id, room.name AS room_name,
              ar.status, ar.scores, ar.updated_at,
              COALESCE(judges.names, '{}') AS judges,
              COALESCE(judges.ids, '{}') AS judge_ids
         FROM queue_entries qe
         JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $1
         ${QUEUE_GROUP_LABEL_JOIN}
         JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $1
         LEFT JOIN rooms room ON room.id = qe.assigned_room_id
         LEFT JOIN attempt_review ar ON ar.attempt_id = qe.id
         LEFT JOIN LATERAL (
           SELECT array_agg(DISTINCT trim(concat(u.name, ' ', u.surname))) AS names,
                  array_agg(DISTINCT u.id) AS ids
             FROM attempt_review_versions v
             JOIN users u ON u.id = v.author_id
                AND u.account_state = 'active' AND u.anonymized_at IS NULL
                AND u.is_test_account = $1
            WHERE v.attempt_id = qe.id
         ) judges ON true
        WHERE ${conditions.join(" AND ")}
        ORDER BY qe.repo_id, qgc_label.queue_group_id,
                 CASE WHEN ar.status IS NULL THEN 1 ELSE 0 END,
                 ar.updated_at DESC NULLS LAST,
                 qe.id DESC
     )`;
}

/** The caller's review scope, or null when they may not see reviews at all (H46). */
export async function optionalReviewScope(
  context: AuthorizationContext,
): Promise<ReviewScope | null> {
  try {
    return await resolveReviewScope(context);
  } catch (error) {
    if (error instanceof ForbiddenError) return null;
    throw error;
  }
}

/** Per-project evaluation shown in the projects table (H46, H55). */
export interface RepoEvaluation {
  reviews: number;
  submitted: number;
  draft: number;
  /** Best nota among submitted reviews; null while none is submitted or the panel has no numeric question. */
  nota: number | null;
  judges: string[];
  /** Best review (submitted with the highest nota, else the latest draft) for the detail view. */
  entryId: number | null;
}

/**
 * `listed` + `repo_eval` CTEs: one aggregate row per project over its
 * per-queue-group best reviews, so a project in two groups counts both.
 * `params[0]` must be the fixture marker, as in every reviews query. `repoIds`
 * null aggregates every project in scope (needed to filter or sort the table).
 */
export function repoEvaluationCte(
  scope: ReviewScope,
  params: unknown[],
  repoIds: number[] | null,
): string {
  const listed = reviewListedCte(scope, repoIds ? { repoIds } : {}, params);
  if (listed === null) {
    return `repo_eval AS (
      SELECT NULL::int AS repo_id, 0 AS reviews, 0 AS submitted, 0 AS draft,
             NULL::numeric AS nota, '{}'::text[] AS judges, NULL::int AS entry_id
       WHERE false)`;
  }
  return `${listed},
    scored AS (SELECT listed.*, ${NOTA_SQL} AS nota_value FROM listed),
    repo_eval AS (
      SELECT scored.repo_id,
             count(*) FILTER (WHERE scored.status IS NOT NULL)::int AS reviews,
             count(*) FILTER (WHERE scored.status = 'submitted')::int AS submitted,
             count(*) FILTER (WHERE scored.status = 'draft')::int AS draft,
             max(scored.nota_value) FILTER (WHERE scored.status = 'submitted') AS nota,
             COALESCE((SELECT array_agg(DISTINCT judge ORDER BY judge)
                         FROM scored own, unnest(own.judges) judge
                        WHERE own.repo_id = scored.repo_id), '{}') AS judges,
             (array_agg(scored.entry_id ORDER BY
                CASE scored.status WHEN 'submitted' THEN 0 ELSE 1 END,
                scored.nota_value DESC NULLS LAST,
                scored.updated_at DESC NULLS LAST,
                scored.entry_id DESC) FILTER (WHERE scored.status IS NOT NULL))[1] AS entry_id
        FROM scored
       GROUP BY scored.repo_id)`;
}

export const EMPTY_EVALUATION: RepoEvaluation = {
  reviews: 0,
  submitted: 0,
  draft: 0,
  nota: null,
  judges: [],
  entryId: null,
};

/** Evaluations of exactly these projects, one query; projects without entries get the empty evaluation. */
export async function loadRepoEvaluations(
  scope: ReviewScope,
  repoIds: number[],
): Promise<Map<number, RepoEvaluation>> {
  const evaluations = new Map<number, RepoEvaluation>();
  if (repoIds.length === 0) return evaluations;
  const params: unknown[] = [scope.fixtureMarker];
  const { rows } = await pool.query(
    `WITH ${repoEvaluationCte(scope, params, repoIds)} SELECT * FROM repo_eval`,
    params,
  );
  for (const row of rows) {
    evaluations.set(Number(row.repo_id), {
      reviews: row.reviews,
      submitted: row.submitted,
      draft: row.draft,
      nota: row.nota === null ? null : Number(row.nota),
      judges: row.judges ?? [],
      entryId: row.entry_id ?? null,
    });
  }
  return evaluations;
}

export async function listReviews(
  scope: ReviewScope,
  filters: ReviewFilters,
): Promise<ReviewRow[]> {
  return (await listReviewsPage(scope, filters, { offset: 0 })).reviews;
}

export interface ReviewStatusCounts {
  submitted: number;
  draft: number;
  none: number;
}

/**
 * One page of the overview; `total` counts every row the filters match and
 * `counts` splits the rows matching every filter except `status` by status,
 * so a status filter can show what each choice would return.
 */
export async function listReviewsPage(
  scope: ReviewScope,
  filters: ReviewFilters,
  page: OptionalPage,
): Promise<{ reviews: ReviewRow[]; total: number; counts: ReviewStatusCounts }> {
  const params: unknown[] = [scope.fixtureMarker];
  const listed = reviewListedCte(scope, filters, params);
  if (listed === null)
    return { reviews: [], total: 0, counts: { submitted: 0, draft: 0, none: 0 } };

  const scopedConditions: string[] = [];
  if (filters.judgeId != null) {
    params.push(filters.judgeId);
    scopedConditions.push(`$${params.length}::int = ANY(listed.judge_ids)`);
  }
  const terms = filters.q ? likeTokens(filters.q) : [];
  if (terms.length > 0) {
    params.push(terms);
    scopedConditions.push(
      matchesAllTokens(
        `concat_ws(' ', listed.challenge_title, listed.repo_name, listed.room_name,
           (SELECT string_agg(applied ->> 'title', ' ')
              FROM jsonb_array_elements(listed.applied_challenges) applied),
           array_to_string(listed.judges, ' '))`,
        `$${params.length}`,
      ),
    );
  }
  let statusCondition = "true";
  if (filters.status === "none") {
    statusCondition = "scoped.status IS NULL";
  } else if (filters.status != null) {
    params.push(filters.status);
    statusCondition = `scoped.status = $${params.length}`;
  }

  const { rows: found } = await pool.query(
    `WITH ${listed},
     scoped AS (
       SELECT listed.*, ${NOTA_SQL} AS nota_value
         FROM listed
        ${scopedConditions.length ? `WHERE ${scopedConditions.join(" AND ")}` : ""}
     ),
     filtered AS (SELECT * FROM scoped WHERE ${statusCondition})
     SELECT (SELECT count(*)::int FROM filtered) AS total,
            (SELECT count(*)::int FROM scoped WHERE status = 'submitted') AS submitted_count,
            (SELECT count(*)::int FROM scoped WHERE status = 'draft') AS draft_count,
            (SELECT count(*)::int FROM scoped WHERE status IS NULL) AS none_count,
            paged.*
       FROM (SELECT 1) one
       LEFT JOIN (
         SELECT * FROM filtered
          ORDER BY ${reviewOrderBy(filters.sort)}
          ${pageClause(page, params)}
       ) paged ON true`,
    params,
  );
  const total: number = found[0].total;
  const counts = {
    submitted: found[0].submitted_count as number,
    draft: found[0].draft_count as number,
    none: found[0].none_count as number,
  };
  const rows = found.filter((row) => row.entry_id !== null);

  const reviews = rows.map(
    (row: {
      entry_id: number;
      challenge_id: number;
      challenge_title: string;
      applied_challenges: Array<{ id: number; title: string }>;
      repo_id: number;
      repo_name: string;
      assigned_room_id: number | null;
      room_name: string | null;
      status: "draft" | "submitted" | null;
      nota_value: string | null;
      updated_at: Date | null;
      judges: string[];
    }) => ({
      entryId: row.entry_id,
      challengeId: row.challenge_id,
      challengeTitle: row.challenge_title,
      appliedChallenges: row.applied_challenges ?? [],
      repoId: row.repo_id,
      repoName: row.repo_name,
      roomId: row.assigned_room_id,
      roomName: row.room_name,
      status: row.status ?? null,
      nota: row.nota_value === null ? null : Number(row.nota_value),
      judges: row.judges ?? [],
      updatedAt: row.updated_at ? row.updated_at.toISOString() : null,
    }),
  );
  return { reviews, total, counts };
}

export interface ReviewFacets {
  queues: Array<{ id: number; title: string }>;
  challenges: Array<{ id: number; title: string }>;
  rooms: Array<{ id: number; name: string }>;
  judges: Array<{ id: number; name: string }>;
}

/** Filter choices over every review the caller's scope reaches, independent of the active filters. */
export async function listReviewFacets(scope: ReviewScope): Promise<ReviewFacets> {
  const params: unknown[] = [scope.fixtureMarker];
  const listed = reviewListedCte(scope, {}, params);
  if (listed === null) return { queues: [], challenges: [], rooms: [], judges: [] };
  const { rows } = await pool.query(
    `WITH ${listed}
     SELECT
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', q.queue_group_id, 'title', q.title)
                                  ORDER BY q.title, q.queue_group_id)
                   FROM (SELECT DISTINCT queue_group_id, challenge_title AS title
                           FROM listed WHERE queue_group_id IS NOT NULL) q), '[]'::jsonb) AS queues,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', ch.id, 'title', ch.title)
                                  ORDER BY ch.title, ch.id)
                   FROM (SELECT DISTINCT (applied ->> 'id')::int AS id, applied ->> 'title' AS title
                           FROM listed, jsonb_array_elements(listed.applied_challenges) applied) ch),
                '[]'::jsonb) AS challenges,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', rm.id, 'name', rm.name)
                                  ORDER BY rm.name, rm.id)
                   FROM (SELECT DISTINCT assigned_room_id AS id, room_name AS name
                           FROM listed WHERE assigned_room_id IS NOT NULL) rm), '[]'::jsonb) AS rooms,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', j.id, 'name', j.name)
                                  ORDER BY j.name, j.id)
                   FROM (SELECT DISTINCT u.id, trim(concat(u.name, ' ', u.surname)) AS name
                           FROM users u
                          WHERE u.id IN (SELECT unnest(judge_ids) FROM listed)) j), '[]'::jsonb) AS judges`,
    params,
  );
  return rows[0];
}

/**
 * Same scoping as listReviews, but for a single entry: an admin reaches any
 * entry in the caller's fixture boundary, a sponsor rep only entries of their
 * own enterprise's challenges.
 * Returns the row's context so callers don't re-query it.
 */
export async function assertEntryInScope(
  scope: ReviewScope,
  entryId: number,
): Promise<{ challengeId: number; repoId: number }> {
  // Review routes are also queue-resource routes: validate the complete
  // challenge/repository/group graph before loading any review projection.
  // This prevents a synthetic QUEUE_ADMIN from using a real entry id to
  // bypass the marker boundary (H54).
  if (!verifiedEntriesByScope.get(scope)?.has(entryId)) {
    await assertQueueEntryScope(pool, scope.actorId, entryId, scope.fixtureMarker);
    markEntryScopeVerified(scope, entryId);
  }
  const { rows } = await pool.query(
    `SELECT qe.challenge_id, qe.repo_id
       FROM queue_entries qe
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
      WHERE qe.id = $1`,
    [entryId, scope.fixtureMarker],
  );
  if (rows.length === 0) throw new NotFoundError("Queue entry not found", { entryId });
  const challengeId: number = rows[0].challenge_id;
  if (!scope.isAdmin && !scope.ownChallengeIds.includes(challengeId)) {
    throw new ForbiddenError("Not allowed to view this challenge's reviews", { challengeId });
  }
  return { challengeId, repoId: rows[0].repo_id };
}

export interface ReviewDetail {
  entryId: number;
  status: string;
  calledAt: string | null;
  presentationStartedAt: string | null;
  completedAt: string | null;
  challenge: {
    id: number;
    title: string;
    appliedChallenges: Array<{ id: number; title: string }>;
    criteria: Question[];
  };
  room: { id: number; name: string; location: string | null } | null;
  project: {
    id: number;
    name: string;
    description: string;
    githubUrl: string | null;
    demoUrl: string | null;
    members: Array<{ id: number | null; name: string; email: string | null }>;
  };
  review: {
    status: "draft" | "submitted" | null;
    scores: Record<string, unknown>;
    notes: string | null;
    updatedAt: string | null;
  };
  versions: Array<{
    id: number;
    authorName: string;
    changedFields: string[];
    createdAt: string;
  }>;
}

const isoOrNull = (value: Date | null | undefined) => value?.toISOString() ?? null;

function reviewMemberView(m: { id: number | null; name: string; email: string | null }) {
  return { id: m.id, name: m.name?.trim() || (m.email ?? ""), email: m.email };
}

function reviewVersionView(v: {
  id: number;
  changed_fields: string[];
  created_at: Date;
  author_name: string | null;
}) {
  return {
    id: v.id,
    authorName: v.author_name?.trim() ?? "",
    changedFields: v.changed_fields,
    createdAt: v.created_at.toISOString(),
  };
}

/** Full ficha behind a reviews-overview row: project, panel questions, answers, history. */
export async function getReviewDetail(scope: ReviewScope, entryId: number): Promise<ReviewDetail> {
  await assertEntryInScope(scope, entryId);

  const { rows } = await pool.query(
    `SELECT qe.id AS entry_id, qe.status, qe.called_at, qe.presentation_started_at, qe.completed_at,
            c.id AS challenge_id, ${QUEUE_GROUP_LABEL_SQL} AS challenge_title,
            ${appliedChallengesSql(2)} AS applied_challenges,
            ${RESOLVED_PANEL_SQL} AS judging_panel_criteria,
            r.id AS repo_id, r.name AS repo_name, r.description, r.github_url, r.demo_url,
            room.id AS room_id, room.name AS room_name, room.location AS room_location,
            ar.status AS review_status, ar.scores, ar.notes, ar.updated_at
       FROM queue_entries qe
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
       ${QUEUE_GROUP_LABEL_JOIN}
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
       LEFT JOIN rooms room ON room.id = qe.assigned_room_id
       LEFT JOIN attempt_review ar ON ar.attempt_id = qe.id
      WHERE qe.id = $1`,
    [entryId, scope.fixtureMarker],
  );
  const row = rows[0];

  // Same union as notify.repoMemberIds, plus invited members who have not yet
  // accepted — the panel still wants to show who is on the team.
  const { rows: memberRows } = await pool.query(
    `SELECT u.id, trim(concat(u.name, ' ', u.surname)) AS name, u.email
       FROM submissions s JOIN users u ON u.id = s.user_id
      WHERE s.repo_id = $1
        AND s.status = 'active' AND u.account_state = 'active' AND u.anonymized_at IS NULL
        AND u.is_test_account = $2
      ORDER BY name`,
    [row.repo_id, scope.fixtureMarker],
  );

  const { rows: versionRows } = await pool.query(
    `SELECT v.id, v.changed_fields, v.created_at, trim(concat(u.name, ' ', u.surname)) AS author_name
       FROM attempt_review_versions v
       JOIN users u ON u.id = v.author_id
          AND u.account_state = 'active' AND u.anonymized_at IS NULL
          AND u.is_test_account = $2
      WHERE v.attempt_id = $1
      ORDER BY v.created_at ASC`,
    [entryId, scope.fixtureMarker],
  );

  const criteria = Array.isArray(row.judging_panel_criteria)
    ? (row.judging_panel_criteria as Question[])
    : [];

  return {
    entryId: row.entry_id,
    status: row.status,
    calledAt: isoOrNull(row.called_at),
    presentationStartedAt: isoOrNull(row.presentation_started_at),
    completedAt: isoOrNull(row.completed_at),
    challenge: {
      id: row.challenge_id,
      title: row.challenge_title,
      appliedChallenges: row.applied_challenges ?? [],
      criteria,
    },
    room: row.room_id
      ? { id: row.room_id, name: row.room_name, location: row.room_location ?? null }
      : null,
    project: {
      id: row.repo_id,
      name: row.repo_name,
      description: row.description ?? "",
      githubUrl: row.github_url,
      demoUrl: row.demo_url,
      members: memberRows.map(reviewMemberView),
    },
    review: {
      status: row.review_status ?? null,
      scores: (row.scores as Record<string, unknown> | null) ?? {},
      notes: row.notes ?? null,
      updatedAt: isoOrNull(row.updated_at),
    },
    versions: versionRows.map(reviewVersionView),
  };
}

/**
 * Message the team behind an evaluation (H46 + H29 channel): reaches every
 * member through the mandatory `queue` notification category, exactly like a
 * call does, and is audited (H53) because it is staff-authored content sent
 * to participants in the event's name.
 */
export async function sendReviewMessage(
  scope: ReviewScope,
  entryId: number,
  actorId: number,
  message: string,
): Promise<{ recipients: number }> {
  const { challengeId, repoId } = await assertEntryInScope(scope, entryId);

  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT trim(concat(name, ' ', surname)) AS full_name
         FROM users WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
      [actorId],
    );
    const senderName: string = rows[0]?.full_name?.trim() || "";

    const recipients = await notifyTeamMessage(client, {
      entryId,
      challengeId,
      repoId,
      senderName,
      message,
      fixtureMarker: scope.fixtureMarker,
    });
    await audit(client, {
      actorId,
      entityType: "queue_entry",
      entityId: entryId,
      action: "review.message_team",
      after: { message, recipients, repoId, challengeId },
    });
    return { recipients };
  });
}

export async function exportReviewsCsv(
  scope: ReviewScope,
  filters: ReviewFilters,
): Promise<string> {
  const rows = await listReviews(scope, filters);
  const header = [
    "queue",
    "challenges",
    "room",
    "project",
    "status",
    "nota",
    "judges",
    "updated_at",
  ];
  return toCsv(
    header,
    rows.map((r) => [
      r.challengeTitle,
      r.appliedChallenges.map((challenge) => challenge.title).join("; "),
      r.roomName ?? "",
      r.repoName,
      r.status ?? "not_evaluated",
      r.nota ?? "",
      r.judges.join("; "),
      r.updatedAt ?? "",
    ]),
  );
}
