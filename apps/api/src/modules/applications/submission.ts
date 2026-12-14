import type { PoolClient } from "pg";
import type { Queryable } from "../../db/pool.js";

import { withTransaction } from "../../db/pool.js";

import { audit } from "../../lib/audit.js";

import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";

import { canonicalCityAnswers, validateResponses } from "../../lib/form-validation.js";

import { activeLibraryFields, validateLibraryAnswers } from "../form-libraries/service.js";

import { lockRoleGraph } from "../identity/role-authority.js";

import { reconcileTicketAccess } from "../logistics/tickets.js";

import { loadUserComms, notifyWaitlisted, sendOne } from "./decision-delivery.js";

import {
  type ApplicationFormVersion,
  enrichTemplate,
  ensureApplicationFormVersion,
  extractDni,
  isInvitedParticipant,
  isWindowOpen,
  privacyNotice,
  requireApplication,
  stripDietaryResponses,
} from "./forms.js";

import { assertCapacityAvailable } from "./internal.js";
import { activeLateGrant } from "./late-grants.js";
import type { ApplicationRow, ResponseRow } from "./types.js";
import { isWaitlistActive } from "./waitlist.js";

// ── create / update draft (H12) ──────────────────────────────────────────────

// 409 if the window is closed (H12), unless the user is an invited participant
// (they can always create drafts) or holds a late submission permit for this
// form (H10, H12).
async function assertDraftWindowOpen(
  client: PoolClient,
  app: ApplicationRow,
  userId: number,
  invited: boolean,
  returnedForFix: boolean,
): Promise<void> {
  if (isWindowOpen(app) || invited || returnedForFix) return;
  if (await activeLateGrant(client, app.id, userId)) return;
  throw new ConflictError("Applications are closed for this form", { applicationId: app.id });
}

async function updateExistingDraft(
  client: PoolClient,
  app: ApplicationRow,
  existing: ResponseRow,
  invited: boolean,
  responses: Record<string, unknown>,
): Promise<ResponseRow> {
  // Existing draft stays editable until submit; anything past draft is locked.
  if (existing.status !== "draft") {
    throw new ConflictError("This application has already been submitted", {
      status: existing.status,
    });
  }
  await assertDraftWindowOpen(
    client,
    app,
    existing.user_id,
    invited,
    Boolean(existing.allow_resubmit_after_close),
  );
  if (existing.application_form_version_id == null) {
    throw new ConflictError("This draft has no immutable form version and must be restarted", {
      code: "form_version_required",
    });
  }
  const updated = await client.query(
    `UPDATE application_responses
        SET responses = $3::jsonb
      WHERE id = $1 AND user_id = $2 RETURNING *`,
    [existing.id, existing.user_id, JSON.stringify(canonicalCityAnswers(responses))],
  );
  return { ...updated.rows[0], can_delete_draft: await canDeleteDraft(client, updated.rows[0]) };
}

export async function saveDraft(
  userId: number,
  applicationId: number,
  responses: Record<string, unknown>,
): Promise<ResponseRow> {
  return withTransaction(async (client) => {
    // Removal owns the user row before it scrubs application responses. Keep
    // the same user-first lock order here so a draft cannot be inserted or
    // updated after the account enters removal_pending.
    const { rows: userRows } = await client.query(
      `SELECT id FROM users
        WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
        FOR UPDATE`,
      [userId],
    );
    if (!userRows[0]) throw new NotFoundError("User not found");
    const app = await requireApplication(client, applicationId);
    const currentForm = await ensureApplicationFormVersion(client, app);
    const invited = await isInvitedParticipant(client, userId, app.event_key);

    const { rows } = await client.query(
      `SELECT * FROM application_responses WHERE user_id = $1 AND application_id = $2 FOR UPDATE`,
      [userId, applicationId],
    );
    const existing = rows[0] as ResponseRow | undefined;
    if (existing) return updateExistingDraft(client, app, existing, invited, responses);

    await assertDraftWindowOpen(client, app, userId, invited, false);
    const inserted = await client.query(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, responses, status)
       VALUES ($1, $2, $3, $4::jsonb, 'draft') RETURNING *`,
      [userId, applicationId, currentForm.id, JSON.stringify(canonicalCityAnswers(responses))],
    );
    return { ...inserted.rows[0], can_delete_draft: true };
  });
}

/** H12: returning a response clears submitted_at, so audit history owns this boundary. */
export async function canDeleteDraft(
  db: Queryable,
  response: Pick<ResponseRow, "id" | "status" | "submitted_at">,
): Promise<boolean> {
  if (response.status !== "draft" || response.submitted_at !== null) return false;
  const { rows } = await db.query(
    `SELECT EXISTS (SELECT 1 FROM audit_log
      WHERE entity_type = 'application_response' AND entity_id = $1
        AND action IN ('submitted', 'returned_to_draft')) AS submitted`,
    [String(response.id)],
  );
  return !rows[0].submitted;
}

/** H12: owners may discard preparation, never a submitted or returned response. */
export async function deleteDraft(userId: number, applicationId: number): Promise<void> {
  await withTransaction(async (client) => {
    const user = await client.query(
      `SELECT id FROM users
       WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
       FOR UPDATE`,
      [userId],
    );
    if (!user.rows[0]) throw new NotFoundError("User not found");
    const { rows } = await client.query<ResponseRow & { previously_submitted: boolean }>(
      `SELECT r.*, EXISTS (
         SELECT 1 FROM audit_log l
         WHERE l.entity_type = 'application_response' AND l.entity_id = r.id::text
           AND l.action IN ('submitted', 'returned_to_draft')
       ) AS previously_submitted
       FROM application_responses r
       WHERE r.user_id = $1 AND r.application_id = $2 FOR UPDATE OF r`,
      [userId, applicationId],
    );
    const response = rows[0];
    if (!response) throw new NotFoundError("No response yet for this application");
    if (
      response.status !== "draft" ||
      response.submitted_at !== null ||
      response.previously_submitted
    ) {
      throw new ConflictError("This application has already been submitted", {
        status: response.status,
      });
    }
    await client.query(`DELETE FROM application_responses WHERE id = $1`, [response.id]);
    await audit(client, {
      actorId: userId,
      entityType: "application_response",
      entityId: response.id,
      action: "draft_deleted",
      source: "web",
      before: { applicationId, status: "draft" },
    });
  });
}

// ── submit (H12) ─────────────────────────────────────────────────────────────

interface SubmitInput {
  responses?: Record<string, unknown>;
  food_intolerances: number[];
  food_intolerance_notes?: string | null;
  shirt_size?: string | null;
  waitlist_ack?: boolean;
}

type LateGrant = Awaited<ReturnType<typeof activeLateGrant>>;
type SubmissionOutcome = "confirmed" | "accepted" | "waitlist" | "review";

interface SubmitContext {
  userId: number;
  applicationId: number;
  existing: ResponseRow;
  invited: boolean;
  lateGrant: LateGrant;
}

/** The enum value stored for an outcome; the API reports `accepted` instead. */
const STORED_STATUS: Record<SubmissionOutcome, string> = {
  confirmed: "confirmed",
  accepted: "accepted_internal",
  waitlist: "waitlist",
  review: "review",
};

async function requireVerifiedSubmitter(
  client: PoolClient,
  userId: number,
): Promise<{ language: string }> {
  const { rows } = await client.query(
    `SELECT email_verified, language FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR UPDATE`,
    [userId],
  );
  if (!rows[0]) throw new NotFoundError("User not found");
  // plan/07 invariant 6: no advancing past submitted without a verified email.
  if (!rows[0].email_verified) {
    throw new ForbiddenError("Verify your email before submitting", {
      code: "email_not_verified",
    });
  }
  return rows[0];
}

async function lockSubmittableDraft(
  client: PoolClient,
  userId: number,
  applicationId: number,
): Promise<ResponseRow> {
  const { rows } = await client.query(
    `SELECT * FROM application_responses WHERE user_id = $1 AND application_id = $2 FOR UPDATE`,
    [userId, applicationId],
  );
  const existing = rows[0] as ResponseRow | undefined;
  if (!existing) throw new NotFoundError("Draft not found — save a draft first");
  return existing;
}

function assertDraftOpenForSubmit(app: ApplicationRow, ctx: SubmitContext): void {
  if (ctx.existing.status !== "draft") {
    throw new ConflictError("This application has already been submitted", {
      status: ctx.existing.status,
    });
  }
  const windowBypass = ctx.invited || ctx.existing.allow_resubmit_after_close || ctx.lateGrant;
  if (!isWindowOpen(app) && !windowBypass) {
    throw new ConflictError("Applications are closed for this form", {
      applicationId: ctx.applicationId,
    });
  }
}

async function requireResponseFormVersion(
  client: PoolClient,
  existing: ResponseRow,
  applicationId: number,
): Promise<ApplicationFormVersion> {
  const { rows } = await client.query<ApplicationFormVersion>(
    `SELECT id, application_id, version, template, sections
       FROM application_form_versions
      WHERE id = $1 AND application_id = $2`,
    [existing.application_form_version_id, applicationId],
  );
  if (!rows[0]) {
    throw new ConflictError("This response is missing its immutable form version", {
      code: "form_version_required",
    });
  }
  return rows[0];
}

/** Food data comes from the submission, falling back to the response's own answers. */
function foodFromSubmission(input: SubmitInput, merged: Record<string, unknown>) {
  const intolerances =
    input.food_intolerances.length > 0
      ? input.food_intolerances
      : ((merged.food_intolerances as number[] | undefined) ?? []);
  return {
    foodIntolerances: intolerances.map(Number),
    foodNotes:
      input.food_intolerance_notes ?? (merged.food_intolerance_notes as string | undefined) ?? null,
  };
}

/** Invited participants gave shirt and food at invite accept; reuse their user row. */
async function resolveFoodData(
  client: PoolClient,
  userId: number,
  input: SubmitInput,
  merged: Record<string, unknown>,
  invited: boolean,
): Promise<{ foodIntolerances: number[]; foodNotes: string | null }> {
  const alreadyOnProfile =
    invited && input.food_intolerances.length === 0 && !merged.food_intolerances;
  if (!alreadyOnProfile) return foodFromSubmission(input, merged);
  const { rows } = await client.query(
    `SELECT food_intolerances, food_intolerance_notes FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
    [userId],
  );
  return {
    foodIntolerances: rows[0]?.food_intolerances ?? [],
    foodNotes: rows[0]?.food_intolerance_notes ?? null,
  };
}

async function validateSubmittedAnswers(
  client: PoolClient,
  app: ApplicationRow,
  formVersion: ApplicationFormVersion,
  merged: Record<string, unknown>,
  userId: number,
): Promise<Record<string, unknown>> {
  const enrichedTemplate = await enrichTemplate(
    app,
    await activeLibraryFields(client, formVersion.template),
  );
  validateResponses(enrichedTemplate, merged);
  await validateLibraryAnswers(client, enrichedTemplate, merged, userId);
  return stripDietaryResponses(merged);
}

// Sensitive/logistics data lives on the user row, not the response (H12).
async function saveSubmitterLogistics(
  client: PoolClient,
  app: ApplicationRow,
  userId: number,
  food: { foodIntolerances: number[]; foodNotes: string | null },
  shirtSize: string | undefined,
  dni: string | null,
): Promise<void> {
  await client.query(
    `UPDATE users
     SET food_intolerances = $2,
         food_intolerance_notes = $3,
         dietary_data_state = CASE
           WHEN cardinality($2::integer[]) > 0 OR NULLIF(BTRIM($3::text), '') IS NOT NULL
           THEN 'present'
           ELSE 'not_provided'
         END,
         -- #933: a form that asks for dietary data records an explicit answer.
         dietary_confirmed_at = CASE WHEN $6 THEN now() ELSE dietary_confirmed_at END,
         shirt_size = COALESCE($4, shirt_size),
         dni = COALESCE($5, dni)
     WHERE id = $1`,
    [
      userId,
      food.foodIntolerances,
      food.foodNotes,
      shirtSize ?? null,
      dni,
      app.ask_food_intolerances,
    ],
  );
}

async function lockApplication(client: PoolClient, applicationId: number): Promise<ApplicationRow> {
  const { rows } = await client.query(`SELECT * FROM applications WHERE id = $1 FOR UPDATE`, [
    applicationId,
  ]);
  return rows[0] as ApplicationRow;
}

/**
 * H11/H12: a form in waitlist mode holds no place for this applicant, who must
 * have been told so before submitting. Invited participants, late permit
 * holders and responses staff returned for a fix skip it.
 */
async function resolveSubmissionOutcome(
  client: PoolClient,
  app: ApplicationRow,
  ctx: SubmitContext,
  waitlistAck: boolean | undefined,
): Promise<{ app: ApplicationRow; outcome: SubmissionOutcome }> {
  if (ctx.invited) return { app, outcome: "confirmed" };
  if (ctx.existing.auto_accept_on_resubmit || ctx.lateGrant?.auto_accept === true) {
    const locked = await lockApplication(client, ctx.applicationId);
    if (locked.capacity != null) {
      await assertCapacityAvailable(client, ctx.applicationId, locked.capacity);
    }
    return { app: locked, outcome: "accepted" };
  }
  if (ctx.lateGrant || ctx.existing.allow_resubmit_after_close || !app.waitlist_enabled) {
    return { app, outcome: "review" };
  }
  const locked = await lockApplication(client, ctx.applicationId);
  if (!isWaitlistActive(locked)) return { app: locked, outcome: "review" };
  if (!waitlistAck) {
    throw new ConflictError("This form is now a waitlist: there are no places left", {
      code: "waitlist_required",
    });
  }
  return { app: locked, outcome: "waitlist" };
}

// Auto-confirm: reconcile the role-derived ticket, stamp confirmed_at, and
// audit confirmed. The invite acceptance path assigns the role; this
// transition only makes the response state durable.
async function confirmInvitedSubmission(
  client: PoolClient,
  userId: number,
  responseId: number,
): Promise<void> {
  await client.query(`UPDATE application_responses SET confirmed_at = now() WHERE id = $1`, [
    responseId,
  ]);
  await reconcileTicketAccess(client, userId);
  await audit(client, {
    actorId: userId,
    entityType: "application_response",
    entityId: responseId,
    action: "confirmed",
    source: "web",
    before: { status: "draft" },
    after: { status: "confirmed" },
  });
}

async function applyOutcomeEffects(
  client: PoolClient,
  ctx: SubmitContext,
  app: ApplicationRow,
  outcome: SubmissionOutcome,
  response: ResponseRow,
): Promise<void> {
  if (outcome === "accepted") await sendOne(client, ctx.userId, response, app);
  // H11: applying while the waitlist is on lands on the waitlist and says so.
  if (outcome === "waitlist") {
    await notifyWaitlisted(client, response, app, await loadUserComms(client, ctx.userId));
  }
  if (outcome === "confirmed") await confirmInvitedSubmission(client, ctx.userId, response.id);
}

export async function submitResponse(
  userId: number,
  applicationId: number,
  input: SubmitInput,
): Promise<{ response: ResponseRow; privacyNotice: string }> {
  return withTransaction(async (client) => {
    await lockRoleGraph(client);
    const app = await requireApplication(client, applicationId);
    const submitter = await requireVerifiedSubmitter(client, userId);
    const existing = await lockSubmittableDraft(client, userId, applicationId);
    const invited = await isInvitedParticipant(client, userId, app.event_key);
    const lateGrant = await activeLateGrant(client, applicationId, userId);
    const ctx: SubmitContext = { userId, applicationId, existing, invited, lateGrant };
    assertDraftOpenForSubmit(app, ctx);
    const formVersion = await requireResponseFormVersion(client, existing, applicationId);

    const merged = { ...existing.responses, ...(input.responses ?? {}) };
    const shirtSize = input.shirt_size ?? (merged.shirt_size as string | undefined);
    if (input.shirt_size) merged.shirt_size = input.shirt_size;
    // Invited participants skip the required check and keep existing values.
    if (!invited && app.ask_shirt_size && !shirtSize) {
      throw new BadRequestError("Shirt size is required for this application type", {
        code: "shirt_size_required",
      });
    }
    const food = await resolveFoodData(client, userId, input, merged, invited);
    // If the form carries a national-ID question (key "dni", any case), mirror
    // its answer onto users.dni — a first-class identity field, like shirt size
    // and food intolerances above (M1: the "DNI" sync; "DNA" in the brief was a
    // typo for DNI). Only non-empty string answers overwrite an existing value.
    const dni = extractDni(merged);
    const storedResponses = await validateSubmittedAnswers(
      client,
      app,
      formVersion,
      merged,
      userId,
    );
    await saveSubmitterLogistics(client, app, userId, food, shirtSize, dni);

    const resolved = await resolveSubmissionOutcome(client, app, ctx, input.waitlist_ack);
    const updated = await client.query(
      `UPDATE application_responses
       SET responses = $3::jsonb,
           status = $4,
           submitted_at = now(),
           -- H14: a reject-and-return reason is for the draft only.
           rejection_reason = NULL,
           allow_resubmit_after_close = false,
           auto_accept_on_resubmit = false
       WHERE id = $1 AND user_id = $2 RETURNING *`,
      [
        existing.id,
        userId,
        JSON.stringify(canonicalCityAnswers(storedResponses)),
        STORED_STATUS[resolved.outcome],
      ],
    );
    // H10: the permit is good for one submission.
    await client.query(
      `DELETE FROM application_late_grants WHERE application_id = $1 AND user_id = $2`,
      [applicationId, userId],
    );
    await applyOutcomeEffects(client, ctx, resolved.app, resolved.outcome, updated.rows[0]);
    await audit(client, {
      actorId: userId,
      entityType: "application_response",
      entityId: existing.id,
      action: "submitted",
      source: "web",
      after: {
        ...(lateGrant ? { lateGrant: true } : {}),
        status: resolved.outcome,
      },
    });

    return {
      response: { ...updated.rows[0], status: resolved.outcome },
      privacyNotice: privacyNotice(submitter.language),
    };
  });
}
