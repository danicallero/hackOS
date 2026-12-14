import type { Capability } from "@hackos/shared/capabilities";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import {
  getRequestAuthorizationContext,
  requireAnyCapability,
  requireCapability,
  userHasCapability,
} from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { pageClause } from "../../lib/pagination.js";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import { previousRejectionsSql } from "./application-reads.js";
import {
  activateDecisionWave,
  createDecisionWave,
  deleteDecisionWave,
  moveDecisionWave,
} from "./decision-waves.js";
import { requireApplication } from "./forms.js";
import { buildResponseWhere, facetValuesSql, orderBySql } from "./response-list-query.js";
import {
  batchDecideSchema,
  batchIdsSchema,
  batchReturnToDraftSchema,
  batchRevertDecisionSchema,
  batchSendDecisionsSchema,
  batchWaitlistSchema,
  decideSchema,
  decisionWaveSchema,
  idParamSchema,
  listResponsesQuerySchema,
  rejectionReasonSchema,
  responseCountsQuerySchema,
  responseIdParamSchema,
  responseIdsQuerySchema,
  returnToDraftSchema,
  revertDecisionSchema,
  reviewUpsertSchema,
  saveDraftSchema,
  sendDecisionsSchema,
  staffNotesSchema,
  waitlistSchema,
} from "./schemas.js";
import {
  batchDecide,
  batchMoveToWaitlist,
  batchReAccept,
  batchResendDecisions,
  batchReturnToDraft,
  batchRevertDecisions,
  batchRevokeSpots,
  batchSendDecisions,
  decide,
  editResponse,
  getConfirmLink,
  getDecisionPool,
  getResponseDetail,
  listUserResponsesForStaff,
  moveToWaitlist,
  reAccept,
  resendDecision,
  returnToDraft,
  revertDecision,
  revokeSpot,
  sendDecision,
  sendDecisionsBatch,
  setRejectionReason,
  setStaffNotes,
  upsertReview,
} from "./service.js";

/**
 * H13 (APPLICATIONS_REVIEW): list + score responses, shared staff notes.
 * H14 (APPLICATIONS_DECIDE): internal accept/reject, batch/individual send,
 * resend.
 */
export function registerReviewRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const capability = (value: Capability) => routeAccess({ kind: "capability", capability: value });
  const anyCapability = (...values: Capability[]) =>
    routeAccess({ kind: "capability", anyOf: values });
  const reviewOrDecide = requireAnyCapability(
    CAPABILITIES.APPLICATIONS_REVIEW,
    CAPABILITIES.APPLICATIONS_DECIDE,
  );
  const reviewOrDecideAccess = anyCapability(
    CAPABILITIES.APPLICATIONS_REVIEW,
    CAPABILITIES.APPLICATIONS_DECIDE,
  );

  // ── H13: list responses for a form, with filters ───────────────────────────
  r.get(
    "/api/applications/:id/responses",
    {
      preHandler: reviewOrDecide,
      config: reviewOrDecideAccess,
      schema: {
        summary: "List a form's responses",
        description:
          "Staff read of every response to a form (H13), with optional filters, each response's aggregate review score, and the caller's own review. Managers may reveal all reviews. Waitlisted responses include their recorded entry origin when available. Filters: `ids` (comma list of response ids, up to 200), `status` (one) or `statuses` (comma list), `search` (case- and accent-insensitive name/email; `include_review_notes=true` also matches the review notes the caller may read), `wave` (decision wave), `dietary` (`yes`/`no`), `my_review` (`reviewed`/`pending`, the caller's own scored review), `answers` (JSON object of field key to accepted values; `food_intolerances` and `shirt_size` are valid keys) and `score_op` (`gt`/`lt`/`eq`) with `score`. `sort` (`id`, `submitted_at`, `avg_score`, `name`, `review_count`, `status`, `decision_sent_at`, `confirmation_expires_at`) with `dir`; missing values sort first ascending, ties break by id. Without `limit` every matching response is returned. With `limit` (1-200) and `offset` the response is one page and also carries `total`, the count of responses matching the same filters.",
        params: idParamSchema,
        querystring: listResponsesQuerySchema,
      },
    },
    async (req) => {
      const canViewAllReviews = await userHasCapability(
        getRequestAuthorizationContext(req),
        CAPABILITIES.APPLICATIONS_MANAGE,
      );
      const form = await requireApplication(pool, req.params.id);
      const { where, params: filterParams } = buildResponseWhere(req.query, {
        applicationId: req.params.id,
        userId: req.userId as number,
        canViewAllReviews,
      });
      // The reviewer parameter follows the filter parameters so the total query can reuse them.
      const params = [...filterParams];
      let reviewFilter = "ar.author_id IS NOT NULL";
      if (!canViewAllReviews) {
        params.push(req.userId as number);
        reviewFilter = `ar.author_id = $${params.length}`;
      }
      const pageSql = pageClause(req.query, params);
      const { rows } = await pool.query(
        `SELECT r.id, r.user_id, NULLIF(concat_ws(' ', u.name, u.surname), '') AS name,
                u.name AS first_name, u.surname AS last_name,
                u.email, u.language AS user_language, u.shirt_size,
                u.food_intolerances, u.food_intolerance_notes, u.dietary_data_state,
                r.status, r.responses, r.rejection_reason, r.return_on_send, r.decision_wave,
                CASE WHEN r.status = 'waitlist' THEN (
                  SELECT CASE al.action WHEN 'submitted' THEN 'direct' ELSE 'staff' END
                  FROM audit_log al
                  WHERE al.entity_type = 'application_response' AND al.entity_id = r.id::text
                    AND al.action IN ('submitted', 'decision_sent')
                    AND al.after->>'status' = 'waitlist'
                    AND (r.submitted_at IS NULL OR al.created_at >= r.submitted_at)
                  ORDER BY al.id DESC LIMIT 1
                ) END AS waitlist_origin,
                ${previousRejectionsSql("r")} AS previous_rejections,
                u.notes AS staff_notes, r.submitted_at, r.decision_sent_at,
                r.confirmed_at, r.declined_at, t.expires_at AS confirmation_expires_at,
                COALESCE(avg(ar.score), NULL) AS avg_score,
                count(ar.author_id)::int AS review_count,
                COALESCE(
                  jsonb_agg(
                    jsonb_build_object(
                      'author_id', ar.author_id, 'author_name', u2.name,
                      'score', ar.score, 'notes', ar.notes, 'updated_at', ar.updated_at
                    ) ORDER BY ar.updated_at DESC
                  ) FILTER (WHERE ${reviewFilter}),
                  '[]'
                ) AS reviews
         FROM application_responses r
         JOIN users u ON u.id = r.user_id
         LEFT JOIN applicant_reviews ar ON ar.response_id = r.id
         LEFT JOIN users u2 ON u2.id = ar.author_id
         LEFT JOIN email_verification_tokens t ON t.id = r.confirmation_token_id
         WHERE ${where}
         GROUP BY r.id, u.name, u.surname, u.email, u.language, u.shirt_size, u.food_intolerances,
                  u.food_intolerance_notes, u.dietary_data_state, u.notes,
                  t.expires_at
         ORDER BY ${orderBySql(req.query)}
         ${pageSql}`,
        params,
      );
      if (req.query.limit === undefined) {
        return { responses: rows, active_decision_wave: form.active_decision_wave };
      }
      const { rows: counted } = await pool.query(
        `SELECT count(*)::int AS total
         FROM application_responses r
         JOIN users u ON u.id = r.user_id
         WHERE ${where}`,
        filterParams,
      );
      return {
        responses: rows,
        active_decision_wave: form.active_decision_wave,
        total: counted[0].total as number,
      };
    },
  );

  async function filterContext(req: { params: { id: number }; userId: number | null }) {
    const form = await requireApplication(pool, req.params.id);
    return {
      activeDecisionWave: form.active_decision_wave,
      applicationId: req.params.id,
      userId: req.userId as number,
      canViewAllReviews: await userHasCapability(
        getRequestAuthorizationContext(req as never),
        CAPABILITIES.APPLICATIONS_MANAGE,
      ),
    };
  }

  // ── H13/H14: option counts for the review tables, independent of paging ────
  r.get(
    "/api/applications/:id/responses/counts",
    {
      preHandler: reviewOrDecide,
      config: reviewOrDecideAccess,
      schema: {
        summary: "Count a form's responses by status, decision wave and answer",
        description:
          "Counts over every response matching the same filters as the list route (H13, H14), so the review tables can show option counts without loading rows. `total` is the matching count; `statuses` counts per status; `facets` counts per answer value for each field key in the comma-separated `facets` parameter (`food_intolerances` and `shirt_size` are valid keys). `active_decision_wave` is the form's current wave. `waves` counts the unsent decisions (internal accepted, rejected, waitlist) per decision wave and ignores every filter, because waves belong to the whole outbox.",
        params: idParamSchema,
        querystring: responseCountsQuerySchema,
      },
    },
    async (req) => {
      const context = await filterContext(req);
      const { facets, ...filters } = req.query;
      const { where, params } = buildResponseWhere(filters, context);
      const from = `FROM application_responses r JOIN users u ON u.id = r.user_id`;
      const [totals, waves, ...facetRows] = await Promise.all([
        pool.query(
          `SELECT r.status, count(*)::int AS n ${from} WHERE ${where} GROUP BY r.status`,
          params,
        ),
        pool.query(
          `SELECT COALESCE(r.decision_wave, 1)::int AS wave, count(*)::int AS n
           ${from}
           WHERE u.account_state = 'active' AND u.anonymized_at IS NULL
             AND u.is_test_account = false AND r.application_id = $1
             AND r.status::text = ANY($2::text[])
           GROUP BY 1 ORDER BY 1`,
          [req.params.id, ["accepted_internal", "rejected_internal", "waitlist_internal"]],
        ),
        ...facets.map((key) => {
          const facetParams = [...params];
          const source = facetValuesSql(key, (value) => {
            facetParams.push(value);
            return `$${facetParams.length}`;
          });
          return pool.query(
            `SELECT f.v AS value, count(DISTINCT r.id)::int AS n
             ${from}
             CROSS JOIN LATERAL ${source} f
             WHERE ${where}
             GROUP BY f.v`,
            facetParams,
          );
        }),
      ]);
      const statuses: Record<string, number> = {};
      let total = 0;
      for (const row of totals.rows) {
        statuses[row.status as string] = row.n as number;
        total += row.n as number;
      }
      return {
        active_decision_wave: context.activeDecisionWave,
        total,
        statuses,
        waves: waves.rows.map((row) => ({ wave: row.wave as number, count: row.n as number })),
        facets: Object.fromEntries(
          facets.map((key, index) => [
            key,
            Object.fromEntries(
              (facetRows[index]?.rows ?? []).map((row) => [row.value as string, row.n as number]),
            ),
          ]),
        ),
      };
    },
  );

  // ── H13/H14: every id of the filtered set (select-all, export, prev/next) ───
  r.get(
    "/api/applications/:id/responses/ids",
    {
      preHandler: reviewOrDecide,
      config: reviewOrDecideAccess,
      schema: {
        summary: "List the ids of every response matching the filters",
        description:
          "Ids, in the requested `sort` order, of every response matching the same filters as the list route (H13, H14). Lets the review tables select the whole filtered set across pages, send decisions in ranked order, export the filtered ids and walk previous/next past a page boundary. Ids only; read rows through the list route.",
        params: idParamSchema,
        querystring: responseIdsQuerySchema,
      },
    },
    async (req) => {
      const context = await filterContext(req);
      const { where, params } = buildResponseWhere(req.query, context);
      const { rows } = await pool.query(
        `SELECT r.id
         FROM application_responses r
         JOIN users u ON u.id = r.user_id
         WHERE ${where}
         ORDER BY ${orderBySql(req.query)}`,
        params,
      );
      const ids = rows.map((row) => row.id as number);
      return { ids, total: ids.length };
    },
  );

  // ── H13: per-reviewer score/notes (own row) ─────────────────────────────────
  r.put(
    "/api/responses/:responseId/my-review",
    {
      preHandler: requireCapability(CAPABILITIES.APPLICATIONS_REVIEW),
      config: capability(CAPABILITIES.APPLICATIONS_REVIEW),
      schema: {
        summary: "Score a response",
        description:
          "Upserts the caller's own review (H13). Audit records score changes and changed field names, never note text. An optional edit_session_id groups autosaves by this caller and response for up to 30 minutes; unchanged saves produce no event (H53).",
        params: responseIdParamSchema,
        body: reviewUpsertSchema,
      },
    },
    async (req) => {
      await upsertReview(
        req.userId as number,
        req.params.responseId,
        req.body.score,
        req.body.notes,
        req.body.edit_session_id,
      );
      return { status: true };
    },
  );

  // ── H13: shared staff notes ─────────────────────────────────────────────────
  r.patch(
    "/api/responses/:responseId/staff-notes",
    {
      preHandler: requireCapability(CAPABILITIES.APPLICATIONS_REVIEW),
      config: capability(CAPABILITIES.APPLICATIONS_REVIEW),
      schema: {
        summary: "Set shared staff notes",
        description:
          "Replaces the shared profile staff notes for the response owner (H13). The same field appears on the user profile.",
        params: responseIdParamSchema,
        body: staffNotesSchema,
      },
    },
    async (req) => {
      await setStaffNotes(
        req.userId as number,
        req.params.responseId,
        req.body.staff_notes ?? null,
      );
      return { status: true };
    },
  );

  // ── H14: internal decision ──────────────────────────────────────────────────
  r.post(
    "/api/responses/:responseId/decide",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Record an internal decision",
        description:
          "Sets a response's internal accept/reject decision (H14), in the active decision wave unless `wave` names an earlier one that still has pending decisions. Not yet visible to the applicant — see send-decision. A rejection with return_to_draft is a reject-and-return: when sent, the response goes back to the applicant as a draft they can resubmit (even after the form closes), with the rejection reason, and reviewers see the earlier rejection in its history.",
        params: responseIdParamSchema,
        body: decideSchema,
      },
    },
    async (req) =>
      decide(
        req.userId as number,
        req.params.responseId,
        req.body.decision,
        req.body.return_to_draft,
        req.body.wave,
      ),
  );

  // ── H14: optional rejection reason ──────────────────────────────────────────
  r.patch(
    "/api/responses/:responseId/rejection-reason",
    {
      preHandler: requireCapability(CAPABILITIES.APPLICATIONS_DECIDE),
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Set the rejection reason",
        description:
          "Adds, changes or clears (null/blank) the optional reason of an unsent internal rejection (H14). Reviewers see it immediately; the applicant only once the rejection is sent, when it is included in the rejection email. 409 unless the response is an unsent internal rejection. Without a reason the email is unchanged.",
        params: responseIdParamSchema,
        body: rejectionReasonSchema,
      },
    },
    async (req) =>
      setRejectionReason(req.userId as number, req.params.responseId, req.body.reason ?? null),
  );

  // ── H14: send an individual decision ────────────────────────────────────────
  r.post(
    "/api/responses/:responseId/send-decision",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Send a decision to the applicant",
        description:
          "Sends the already-recorded internal decision as the applicant-facing accept/reject email (H14); a reject-and-return instead returns the response to the applicant as a draft and emails them the reason. 409 if there is no unsent internal decision.",
        params: responseIdParamSchema,
      },
    },
    async (req) => sendDecision(req.userId as number, req.params.responseId),
  );

  r.post(
    "/api/applications/:id/decision-waves",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Start a new decision wave",
        description:
          "Makes a new wave active for upcoming internal decisions without sending any (H14).",
        params: idParamSchema,
        body: z.object({ active_wave: decisionWaveSchema }),
      },
    },
    (req) => createDecisionWave(req.userId as number, req.params.id, req.body.active_wave),
  );

  r.post(
    "/api/applications/:id/decision-waves/activate",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Make an existing decision wave active",
        description:
          "Directs new internal decisions to a wave that still has pending decisions without moving or sending existing decisions (H14).",
        params: idParamSchema,
        body: z.object({ wave: decisionWaveSchema, active_wave: decisionWaveSchema }),
      },
    },
    (req) =>
      activateDecisionWave(
        req.userId as number,
        req.params.id,
        req.body.wave,
        req.body.active_wave,
      ),
  );

  r.post(
    "/api/applications/:id/decision-waves/delete",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Delete the empty active decision wave",
        description:
          "Discards the active wave when it holds no pending decisions and re-activates the latest earlier wave that does (H14). The wave number is released for the next new wave, but never below one already used by a communicated decision. 409 if the wave still has pending decisions, is not the active one, or there is no earlier wave to return to.",
        params: idParamSchema,
        body: z.object({ wave: decisionWaveSchema, active_wave: decisionWaveSchema }),
      },
    },
    (req) =>
      deleteDecisionWave(req.userId as number, req.params.id, req.body.wave, req.body.active_wave),
  );

  r.post(
    "/api/applications/:id/decision-waves/move",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Move unsent decisions between waves",
        description:
          "Moves selected internal decisions to another existing wave in the same form (H14). Fails atomically if any selected decision is no longer in the source wave.",
        params: idParamSchema,
        body: batchIdsSchema.extend({ from_wave: decisionWaveSchema, to_wave: decisionWaveSchema }),
      },
    },
    (req) =>
      moveDecisionWave(
        req.userId as number,
        req.params.id,
        req.body.response_ids,
        req.body.from_wave,
        req.body.to_wave,
      ),
  );

  // ── H14: batch send one decision wave ─────────────────────────
  r.post(
    "/api/applications/:id/send-decisions",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Send unsent decisions in one wave",
        description:
          "Sends the applicant-facing email for every response with an unsent internal decision in the chosen wave (H14). Defaults to the active wave; `include_accepted` (default on), `include_rejected` and `include_waitlisted` (default off) choose which kinds of decision are sent.",
        params: idParamSchema,
        body: sendDecisionsSchema,
      },
    },
    async (req) =>
      sendDecisionsBatch(req.userId as number, req.params.id, {
        accepted: req.body.include_accepted,
        rejected: req.body.include_rejected,
        waitlisted: req.body.include_waitlisted,
        wave: req.body.wave,
      }),
  );

  // ── H13/H14: record an unsent waitlist decision ──────────────
  r.post(
    "/api/responses/:responseId/waitlist",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Move a response to the waitlist",
        description:
          "Moves a response that has not been communicated (in review, or with an unsent internal decision) to the waitlist as an unsent decision (H13, H14): the applicant is told only when decisions are sent. It is placed in the active decision wave unless `wave` names an earlier one with pending decisions. It holds no place and does not count against capacity; staff can later accept it with the normal decision. An Idempotency-Key replays the first result.",
        params: responseIdParamSchema,
        body: waitlistSchema,
      },
    },
    async (req) => moveToWaitlist(req.userId as number, req.params.responseId, req.body.wave),
  );

  // ── H15: resend (second chance for the expired) ─────────────────────────────
  r.post(
    "/api/responses/:responseId/resend-decision",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Resend a decision",
        description:
          "Re-sends the decision email for a response already at accepted, rejected, or expired (H15) — an expired one returns to accepted, giving a second chance, if the form has capacity. Each resend issues a new confirmation link and invalidates the previous one; an Idempotency-Key replays the first result instead of emailing again.",
        params: responseIdParamSchema,
      },
    },
    async (req) => resendDecision(req.userId as number, req.params.responseId),
  );

  // ── re-accept a declined/rejected/expired response ───────────────────────────
  r.post(
    "/api/responses/:responseId/re-accept",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Re-accept a response",
        description:
          "Moves a declined, rejected, or expired response back to accepted with a fresh confirmation token and applicant notification in each enabled in-app, email, and push channel; re-checks capacity. An Idempotency-Key replays the completed operation without sending duplicate notifications.",
        params: responseIdParamSchema,
      },
    },
    async (req) => reAccept(req.userId as number, req.params.responseId),
  );

  // ── revoke an accepted/confirmed spot → rejected (works post-confirmation) ────
  r.post(
    "/api/responses/:responseId/revoke-spot",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Revoke an accepted or confirmed spot",
        description:
          "Moves an accepted or confirmed response to rejected. Works post-confirmation, unlike a normal decision reversal.",
        params: responseIdParamSchema,
      },
    },
    async (req) => revokeSpot(req.userId as number, req.params.responseId),
  );

  // ── M3.3: one user's responses for their profile Application tab ─────────────
  r.get(
    "/api/users/:id/applications",
    {
      preHandler: reviewOrDecide,
      config: reviewOrDecideAccess,
      schema: {
        summary: "Get a user's application responses",
        description:
          "Every response a user has submitted, across all forms — what the admin panel's profile Application tab shows.",
        params: idParamSchema,
      },
    },
    async (req) => ({ responses: await listUserResponsesForStaff(req.params.id) }),
  );

  // ── decision pool (accepted/rejected/declined grouped for the review UI) ─────
  r.get(
    "/api/applications/:id/decision-pool",
    {
      preHandler: reviewOrDecide,
      config: reviewOrDecideAccess,
      schema: {
        summary: "Get a form's decision pool",
        description:
          "Responses for a form grouped by decision outcome (accepted/rejected/declined/expired, internal and sent), for the review UI's decision-pool view.",
        params: idParamSchema,
      },
    },
    async (req) => getDecisionPool(req.params.id),
  );

  // ── H14: revert a decision to review, or flip an unsent internal decision ────
  r.post(
    "/api/responses/:responseId/return-to-draft",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Return a response to the applicant as a draft",
        description:
          "Returns a response to its owner for editing (H12, H14). A confirmed response keeps its application-granted role only when auto-accept is enabled; without auto-accept, that role and live ticket access are revoked until it is reviewed and confirmed again. The decision-maker can permit this specific draft to submit after the form closes and can make its next valid submission automatically accepted with a new confirmation email. An Idempotency-Key prevents duplicate state changes.",
        params: responseIdParamSchema,
        body: returnToDraftSchema,
      },
    },
    async (req) => returnToDraft(req.userId as number, req.params.responseId, req.body),
  );

  r.post(
    "/api/responses/:responseId/revert-decision",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Revert a decision",
        description:
          "Sends a decided response back to review, or flips/un-sends an internal decision to the other outcome (H14). return_to_draft (rejections only) marks or unmarks an unsent rejection as reject-and-return.",
        params: responseIdParamSchema,
        body: revertDecisionSchema,
      },
    },
    async (req) =>
      revertDecision(
        req.userId as number,
        req.params.responseId,
        req.body.decision,
        req.body.return_to_draft,
      ),
  );

  // ── H15: get confirm link with token ─────────────────────────────────────────
  r.get(
    "/api/responses/:responseId/confirm-link",
    {
      preHandler: requireCapability(CAPABILITIES.APPLICATIONS_DECIDE),
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Get a response's confirm link",
        description:
          "Returns the H15 confirmation link and its expiry for a response still holding an unexpired token, so staff can hand it to an applicant directly.",
        params: responseIdParamSchema,
      },
    },
    async (req) => {
      const link = await getConfirmLink(req.params.responseId);
      if (!link) return { confirm_url: null };
      return {
        confirm_url: `/applications/confirm#token=${link.token}`,
        expires_at: link.expiresAt,
      };
    },
  );

  // ── single response detail with available actions ────────────────────────────
  r.get(
    "/api/responses/:responseId",
    {
      preHandler: reviewOrDecide,
      config: reviewOrDecideAccess,
      schema: {
        summary: "Get response detail",
        description:
          "Full staff-facing detail for one response, including the current form template used by answer editing and its available next actions given its current status.",
        params: responseIdParamSchema,
      },
    },
    async (req) => {
      const canViewAllReviews = await userHasCapability(
        getRequestAuthorizationContext(req),
        CAPABILITIES.APPLICATIONS_MANAGE,
      );
      return getResponseDetail(req.params.responseId, req.userId as number, canViewAllReviews);
    },
  );

  // ── staff edit response form data ────────────────────────────────────────────
  r.put(
    "/api/responses/:responseId",
    {
      preHandler: requireCapability(CAPABILITIES.APPLICATIONS_EDIT_RESPONSE),
      config: capability(CAPABILITIES.APPLICATIONS_EDIT_RESPONSE),
      schema: {
        summary: "Edit a response's form data",
        description:
          "Staff correction of a response's submitted form answers. Validation uses the form's current field types and rules, matching the editor staff see.",
        params: responseIdParamSchema,
        body: saveDraftSchema,
      },
    },
    async (req) => editResponse(req.userId as number, req.params.responseId, req.body.responses),
  );

  // ── batch operations ─────────────────────────────────────────────────────────
  r.post(
    "/api/responses/batch/decide",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Batch internal decision",
        description:
          "Records the same internal accept/reject decision (H14), optionally in an earlier decision wave, for each response id; return_to_draft makes the rejections reject-and-return. Per-row failures are collected rather than aborting the batch.",
        body: batchDecideSchema,
      },
    },
    async (req) =>
      batchDecide(
        req.userId as number,
        req.body.response_ids,
        req.body.decision,
        req.body.return_to_draft,
        req.body.wave,
      ),
  );

  r.post(
    "/api/responses/batch/waitlist",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Batch move responses to the waitlist",
        description:
          "Moves each response id to the waitlist as an unsent decision (H13, H14); applicants are told when decisions are sent. Per-row failures are collected rather than aborting the batch, each with a stable `code`. An Idempotency-Key replays the completed batch.",
        body: batchWaitlistSchema,
      },
    },
    async (req) => batchMoveToWaitlist(req.userId as number, req.body.response_ids, req.body.wave),
  );

  r.post(
    "/api/responses/batch/send-decision",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Batch send never-sent decisions",
        description:
          "Sends the applicant-facing decision email for each response id, only for responses with an unsent internal decision (H14). When wave is provided, membership is checked before sending.",
        body: batchSendDecisionsSchema,
      },
    },
    async (req) => batchSendDecisions(req.userId as number, req.body.response_ids, req.body.wave),
  );

  // ── H14/H15: batch re-send already-sent decisions (accepted/rejected/expired) ─
  r.post(
    "/api/responses/batch/resend-decision",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Batch re-send already-sent decisions",
        description:
          "Explicitly re-sends the decision email for each response id, for responses " +
          "already at accepted, rejected, or expired (an expired one returns to accepted — " +
          "a second chance, if the form has capacity). Distinct from batch send-decision, which only " +
          "sends never-sent internal decisions and never resends. An Idempotency-Key replays the " +
          "completed batch without emailing again. Each skipped id carries a stable `code`.",
        body: batchIdsSchema,
      },
    },
    async (req) => batchResendDecisions(req.userId as number, req.body.response_ids),
  );

  r.post(
    "/api/responses/batch/return-to-draft",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Batch return responses to their applicants as drafts",
        description:
          "Applies the single return-to-draft action (H12, H14) to each response id with the same late-submission and auto-accept options. Per-row failures are collected with a stable `code` rather than aborting the batch. An Idempotency-Key replays the completed batch.",
        body: batchReturnToDraftSchema,
      },
    },
    async (req) =>
      batchReturnToDraft(req.userId as number, req.body.response_ids, {
        allow_resubmit_after_close: req.body.allow_resubmit_after_close,
        auto_accept_on_resubmit: req.body.auto_accept_on_resubmit,
      }),
  );

  r.post(
    "/api/responses/batch/revert-decision",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Batch revert decisions",
        description:
          "Reverts the decision for each response id — to review, or to the other internal decision (H14); return_to_draft marks rejections as reject-and-return.",
        body: batchRevertDecisionSchema,
      },
    },
    async (req) =>
      batchRevertDecisions(
        req.userId as number,
        req.body.response_ids,
        req.body.decision,
        req.body.return_to_draft,
      ),
  );

  // ── batch re-accept (declined/rejected/expired → accepted) ───────────────────
  r.post(
    "/api/responses/batch/re-accept",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Batch re-accept",
        description:
          "Moves each declined, rejected, or expired response id back to accepted, enqueuing applicant notifications in each enabled in-app, email, and push channel, and re-checking capacity for each. An Idempotency-Key replays the completed batch without repeating notifications.",
        body: batchIdsSchema,
      },
    },
    async (req) => batchReAccept(req.userId as number, req.body.response_ids),
  );

  // ── batch revoke spots (accepted/confirmed → rejected) ───────────────────────
  r.post(
    "/api/responses/batch/revoke-spot",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_DECIDE), idempotencyGuard],
      config: capability(CAPABILITIES.APPLICATIONS_DECIDE),
      schema: {
        summary: "Batch revoke spots",
        description: "Moves each accepted or confirmed response id to rejected.",
        body: batchIdsSchema,
      },
    },
    async (req) => batchRevokeSpots(req.userId as number, req.body.response_ids),
  );
}
