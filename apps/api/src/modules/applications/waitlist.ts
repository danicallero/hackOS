import { withTransaction } from "../../db/pool.js";

import { audit } from "../../lib/audit.js";
import { assertVerifiedPrimaryEmail } from "../../lib/email-verification.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";

import { placeInDecisionWave } from "./decision-waves.js";
import { invalidateConfirmationToken, lockResponse } from "./internal.js";

import type { ApplicationRow, ResponseRow } from "./types.js";

/**
 * H11/H12 waitlist: staff switch a form into waitlist mode by hand
 * (`waitlist_enabled`). A closed window still closes the form completely; the
 * waitlist never reopens it.
 */
export function isWaitlistActive(app: Pick<ApplicationRow, "waitlist_enabled">): boolean {
  return app.waitlist_enabled;
}

/**
 * H13/H14: staff put a reviewed applicant on the waitlist. Like accept/reject
 * this is an unsent internal decision (`waitlist_internal`): the applicant is
 * told only when staff send decisions (`sendOne`).
 */
export async function moveToWaitlist(
  actorId: number,
  responseId: number,
  wave?: number,
): Promise<ResponseRow> {
  return withTransaction(async (client) => {
    const resp = await lockResponse(client, responseId, actorId);
    const { rows: appRows } = await client.query(
      "SELECT * FROM applications WHERE id = $1 FOR UPDATE",
      [resp.application_id],
    );
    if (
      resp.status !== "review" &&
      resp.status !== "accepted_internal" &&
      resp.status !== "rejected_internal"
    ) {
      throw new ConflictError(
        "Only responses that have not been communicated can join the waitlist",
        {
          status: resp.status,
        },
      );
    }
    const { rows } = await client.query(
      `UPDATE application_responses
          SET status = 'waitlist_internal', decision_sent_at = NULL, return_on_send = false,
              rejection_reason = NULL
        WHERE id = $1 RETURNING *`,
      [responseId],
    );
    await audit(client, {
      actorId,
      entityType: "application_response",
      entityId: responseId,
      action: "moved_to_waitlist",
      before: { status: resp.status },
      after: { status: "waitlist_internal", decision_sent_at: null },
      reason: "internal decision (unsent)",
    });
    return (
      (await placeInDecisionWave(client, appRows[0] as ApplicationRow, responseId, wave)) ??
      (rows[0] as ResponseRow)
    );
  });
}

/**
 * H12: an applicant on the waitlist (joined directly or moved there by staff)
 * gives up the chance of a place. Same terminal state as declining an accepted
 * spot, so staff can still re-accept them. `waitlist_withdrawn_at` (equal to
 * `declined_at`) and the audit action tell the two apart.
 */
export async function withdrawFromWaitlist(
  userId: number,
  applicationId: number,
): Promise<{ status: string }> {
  return withTransaction(async (client) => {
    await assertVerifiedPrimaryEmail(client, userId, { forUpdate: true });
    const { rows } = await client.query(
      `SELECT r.id FROM application_responses r
         JOIN applications a ON a.id = r.application_id
        WHERE r.user_id = $1 AND r.application_id = $2 AND a.event_key = current_edition()`,
      [userId, applicationId],
    );
    if (!rows[0]) throw new NotFoundError("No response yet for this application");
    const resp = await lockResponse(client, Number(rows[0].id));
    if (resp.user_id !== userId) throw new ForbiddenError("Not your application");
    if (resp.status !== "waitlist") {
      throw new ConflictError("Only a waitlisted application can be withdrawn here", {
        status: resp.status,
      });
    }
    await client.query(
      `UPDATE application_responses
          SET status = 'declined', declined_at = now(), waitlist_withdrawn_at = now()
        WHERE id = $1`,
      [resp.id],
    );
    if (resp.confirmation_token_id) {
      await invalidateConfirmationToken(client, resp.confirmation_token_id);
    }
    await audit(client, {
      actorId: userId,
      entityType: "application_response",
      entityId: resp.id,
      action: "waitlist_withdrawn",
      source: "web",
      before: { status: "waitlist" },
      after: { status: "declined" },
    });
    return { status: "declined" };
  });
}
