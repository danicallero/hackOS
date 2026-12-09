import type pg from "pg";

import { withTransaction } from "../../db/pool.js";

import { audit } from "../../lib/audit.js";

import { lockRoleGraph } from "../identity/role-authority.js";

import { reconcileTicketAccess } from "../logistics/tickets.js";

import {
  invalidateConfirmationToken,
  lockResponse,
  pushTicketVoid,
  recordRejection,
  revokeApplicationGrantedRoles,
} from "./internal.js";

import type { ResponseRow } from "./types.js";

/** H12/H14: give an applicant their response back for revision. An applicant
 * keeps an application-granted role only when the next submit is configured
 * for auto-accept; otherwise the role and live ticket access are revoked until
 * a later review/confirmation restores them. */
export async function returnToDraft(
  actorId: number,
  responseId: number,
  input: { allow_resubmit_after_close: boolean; auto_accept_on_resubmit: boolean },
): Promise<ResponseRow> {
  let voidedPassIds: number[] = [];
  const result = await withTransaction(async (client) => {
    await lockRoleGraph(client);
    const response = await lockResponse(client, responseId, actorId);
    if (response.status === "draft") return { response, userId: response.user_id };
    const wasConfirmed = response.status === "confirmed";
    if (response.confirmation_token_id) {
      await invalidateConfirmationToken(client, response.confirmation_token_id);
    }
    // H13: a returned rejection stays visible to whoever re-reviews it.
    await recordRejection(client, response, actorId, false);
    const { rows } = await client.query(
      `UPDATE application_responses
          SET status = 'draft', return_on_send = false, decision_sent_at = NULL, confirmation_token_id = NULL,
              confirmed_at = NULL, declined_at = NULL, submitted_at = NULL,
              rejection_reason = NULL, draft_reminders_sent = 0, draft_reminded_at = NULL,
              allow_resubmit_after_close = $2, auto_accept_on_resubmit = $3
        WHERE id = $1 RETURNING *`,
      [responseId, input.allow_resubmit_after_close, input.auto_accept_on_resubmit],
    );
    let roleRevoked = false;
    if (!input.auto_accept_on_resubmit) {
      const revoked = await revokeApplicationGrantedRoles(
        client,
        response.user_id,
        response.application_id,
        actorId,
      );
      roleRevoked = wasConfirmed || revoked > 0;
      voidedPassIds = (await reconcileTicketAccess(client, response.user_id)).voidedPassIds;
    }
    await audit(client, {
      actorId,
      entityType: "application_response",
      entityId: responseId,
      action: "returned_to_draft",
      before: { status: response.status },
      after: {
        status: "draft",
        ...input,
        ...(roleRevoked ? { applicationRoleRevoked: true } : {}),
      },
    });
    return { response: rows[0] as ResponseRow, userId: response.user_id };
  });
  if (voidedPassIds.length > 0) await pushTicketVoid(result.userId, voidedPassIds);
  return result.response;
}

// ── review (H13) ─────────────────────────────────────────────────────────────

/** H53: folds this save into the author's audit row of the last 30 minutes, if one exists. */
async function mergeIntoEditSession(
  client: pg.PoolClient,
  session: { authorId: number; responseId: number; editSessionId: string },
  score: number | null,
  changedFields: string[],
): Promise<boolean> {
  const merged = await client.query(
    `UPDATE audit_log
        SET last_edited_at = clock_timestamp(),
          changed_fields = ARRAY(SELECT DISTINCT unnest(changed_fields || ARRAY(SELECT jsonb_array_elements_text($5::jsonb)))),
          after = after || jsonb_build_object(
          'score', $4::int, 'last_edited_at', clock_timestamp(),
          'changed_fields', (SELECT jsonb_agg(DISTINCT field)
            FROM jsonb_array_elements_text((after->'changed_fields') || $5::jsonb) AS fields(field)))
      WHERE id = (SELECT id FROM audit_log
        WHERE actor_id = $1 AND entity_type = 'application_response' AND entity_id = $2
          AND action = 'review_scored' AND after->>'edit_session_id' = $3
          AND created_at > now() - interval '30 minutes'
        ORDER BY id DESC LIMIT 1)
      RETURNING id`,
    [
      session.authorId,
      String(session.responseId),
      session.editSessionId,
      score,
      JSON.stringify(changedFields),
    ],
  );
  return Boolean(merged.rowCount);
}

type ReviewValues = { score: number | null; notes: string | null };

async function readOwnReview(
  client: pg.PoolClient,
  responseId: number,
  authorId: number,
): Promise<ReviewValues> {
  const { rows } = await client.query<ReviewValues>(
    `SELECT score, notes FROM applicant_reviews WHERE response_id = $1 AND author_id = $2`,
    [responseId, authorId],
  );
  return rows[0] ?? { score: null, notes: null };
}

function changedReviewFields(before: ReviewValues, next: ReviewValues): string[] {
  return (["score", "notes"] as const).filter((field) => before[field] !== next[field]);
}

export async function upsertReview(
  authorId: number,
  responseId: number,
  score: number | null | undefined,
  notes: string | null | undefined,
  editSessionId?: string,
): Promise<void> {
  await withTransaction(async (client) => {
    await lockResponse(client, responseId, authorId); // ensures the response exists and is in scope
    const before = await readOwnReview(client, responseId, authorId);
    const next = { score: score ?? null, notes: notes ?? null };
    // H53: one bounded editing session, without retaining private review text.
    // The response lock serializes saves, including the first audit insertion.
    const changedFields = changedReviewFields(before, next);
    if (changedFields.length === 0) return;
    await client.query(
      `INSERT INTO applicant_reviews (response_id, author_id, score, notes)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (response_id, author_id)
       DO UPDATE SET score = EXCLUDED.score, notes = EXCLUDED.notes`,
      [responseId, authorId, next.score, next.notes],
    );
    const session = editSessionId && { authorId, responseId, editSessionId };
    if (session && (await mergeIntoEditSession(client, session, next.score, changedFields))) return;
    await audit(client, {
      actorId: authorId,
      entityType: "application_response",
      entityId: responseId,
      action: "review_scored",
      before: { score: before.score },
      after: {
        score: next.score,
        changed_fields: changedFields,
        ...(editSessionId ? { edit_session_id: editSessionId } : {}),
        last_edited_at: new Date().toISOString(),
      },
    });
  });
}

export async function setStaffNotes(
  actorId: number,
  responseId: number,
  staffNotes: string | null,
): Promise<void> {
  await withTransaction(async (client) => {
    const response = await lockResponse(client, responseId, actorId);
    const { rows: users } = await client.query<{ notes: string | null }>(
      `SELECT notes FROM users WHERE id = $1 FOR UPDATE`,
      [response.user_id],
    );
    if (users[0]?.notes === staffNotes) return;
    await client.query(`UPDATE users SET notes = $2 WHERE id = $1`, [response.user_id, staffNotes]);
    await audit(client, {
      actorId,
      entityType: "user",
      entityId: response.user_id,
      action: "staff_notes_updated",
      after: { changed_fields: ["notes"] },
    });
  });
}
