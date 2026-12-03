import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { pool } from "../../db/pool.js";
import { requireAuth } from "../../lib/capabilities.js";
import { NotFoundError } from "../../lib/errors.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import { activeLibraryFields } from "../form-libraries/service.js";
import { decisionSenderAddress } from "../notifications/channels/email.js";
import { idParamSchema, saveDraftSchema, submitSchema } from "./schemas.js";
import {
  canDeleteDraft,
  deleteDraft,
  enrichTemplate,
  listMyResponses,
  maskResponse,
  saveDraft,
  submitResponse,
  withdrawFromWaitlist,
} from "./service.js";

/**
 * H12 (authenticated): fill in a form, save a draft, submit, and check status.
 * The applicant view masks internal accepted/rejected as "review" until the
 * decision is actually sent (H14).
 */
export function registerMeRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  // List my responses across all forms.
  r.get(
    "/api/me/applications",
    {
      preHandler: requireAuth,
      config: routeAccess({ kind: "authenticated" }),
      schema: {
        summary: "List my application responses",
        description:
          "Every response the caller has started or submitted, across all forms (H12), with can_delete_draft indicating whether the owner may discard a never-submitted draft and closed marking a draft that can no longer be submitted because its window closed.",
      },
    },
    async (req) => ({
      responses: await listMyResponses(req.userId as number),
    }),
  );

  // My response for one form (draft included), with masked status.
  r.get(
    "/api/applications/:id/response",
    {
      preHandler: requireAuth,
      config: routeAccess({ kind: "authenticated" }),
      schema: {
        summary: "Get my response for one form",
        description:
          "Returns the caller's own answers, deletion eligibility (can_delete_draft) and the immutable form snapshot they answered, including for a closed form. Retired library questions are hidden in editable drafts so deleting a required catalog cannot strand an application. Submitted definitions remain unchanged. Internal accepted/rejected status is masked as 'review' until the decision is sent (H12, H14).",
        params: idParamSchema,
      },
    },
    async (req) => {
      const { rows } = await pool.query(
        `SELECT fv.template, fv.sections,
                a.name AS application_name, a.description AS application_description,
                a.open_at, a.close_at,
                a.ask_shirt_size, a.ask_food_intolerances,
                r.*, t.expires_at AS confirmation_expires_at
         FROM application_responses r
         JOIN applications a ON a.id = r.application_id
         JOIN application_form_versions fv
           ON fv.id = r.application_form_version_id
          AND fv.application_id = r.application_id
         LEFT JOIN email_verification_tokens t ON t.id = r.confirmation_token_id
         WHERE r.user_id = $1 AND r.application_id = $2`,
        [req.userId, req.params.id],
      );
      if (!rows[0]) throw new NotFoundError("No response yet for this application");
      const { template, sections, ask_shirt_size, ask_food_intolerances, ...row } = rows[0];
      const enriched = await enrichTemplate(
        { ask_shirt_size, ask_food_intolerances },
        row.status === "draft" ? await activeLibraryFields(pool, template) : template,
      );
      const { rows: userRows } = await pool.query(
        `SELECT shirt_size, food_intolerances, food_intolerance_notes, dietary_data_state
         FROM users
        WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
        [req.userId],
      );
      return {
        ...maskResponse(row),
        can_delete_draft: await canDeleteDraft(pool, row),
        template: enriched,
        sections,
        ask_shirt_size,
        ask_food_intolerances,
        shirt_size: userRows[0]?.shirt_size ?? null,
        food_intolerances: userRows[0]?.food_intolerances ?? [],
        food_intolerance_notes: userRows[0]?.food_intolerance_notes ?? null,
        dietary_data_state: userRows[0]?.dietary_data_state ?? "not_provided",
      };
    },
  );

  // Create/update my draft (H12): 409 if the window is closed for a NEW draft.
  r.put(
    "/api/applications/:id/response",
    {
      preHandler: requireAuth,
      config: routeAccess({ kind: "authenticated", emailVerification: "none" }),
      schema: {
        summary: "Save my draft response",
        description:
          "Creates or updates the caller's draft for a form and returns can_delete_draft eligibility (H12). 409 if the window is closed and no draft exists yet for this form.",
        params: idParamSchema,
        body: saveDraftSchema,
      },
    },
    async (req) => {
      const row = await saveDraft(req.userId as number, req.params.id, req.body.responses);
      return maskResponse(row);
    },
  );

  r.delete(
    "/api/applications/:id/response",
    {
      preHandler: [requireAuth, idempotencyGuard],
      config: routeAccess({ kind: "authenticated", emailVerification: "none" }),
      schema: {
        summary: "Delete my unsubmitted draft",
        description:
          "Deletes only the caller's draft that has never been submitted (H12), even after the form closes and before email verification. Submitted responses and drafts returned by staff are rejected with 409. The deletion is transactional, audited and idempotent.",
        params: idParamSchema,
      },
    },
    async (req, reply) => {
      await deleteDraft(req.userId as number, req.params.id);
      return reply.code(204).send();
    },
  );

  // Submit (H12): verified-email gate, template validation, sensitive data to users row.
  r.post(
    "/api/applications/:id/response/submit",
    {
      preHandler: requireAuth,
      config: routeAccess({ kind: "authenticated" }),
      schema: {
        summary: "Submit my response",
        description:
          "Submits the caller's response for staff review (H12): validates the answers against the form's template and requires a verified email before accepting the submission. `decision_sender` is the address the decision email will come from, so the applicant can watch for it.",
        params: idParamSchema,
        body: submitSchema,
      },
    },
    async (req) => {
      const { response, privacyNotice } = await submitResponse(
        req.userId as number,
        req.params.id,
        req.body,
      );
      return {
        response: maskResponse(response),
        privacy_notice: privacyNotice,
        decision_sender: decisionSenderAddress(),
      };
    },
  );

  // H12: leave the waitlist.
  r.post(
    "/api/applications/:id/response/withdraw",
    {
      preHandler: [requireAuth, idempotencyGuard],
      config: routeAccess({ kind: "authenticated" }),
      schema: {
        summary: "Leave the waitlist",
        description:
          "The caller gives up their waitlisted application (H12): it moves to declined, like declining an offered place, and staff can still re-accept it later. 409 unless the response is on the waitlist. Transactional, audited and idempotent.",
        params: idParamSchema,
      },
    },
    async (req) => withdrawFromWaitlist(req.userId as number, req.params.id),
  );
}
