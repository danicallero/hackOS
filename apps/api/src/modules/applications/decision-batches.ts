import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Queryable } from "../../db/pool.js";
import { pool } from "../../db/pool.js";

import { AppError, NotFoundError } from "../../lib/errors.js";

import { batchSkipCode } from "./batch-skip.js";

import {
  decide,
  reAccept,
  resendDecision,
  revertDecision,
  revokeSpot,
  sendDecision,
} from "./decisions.js";

import { returnToDraft } from "./review.js";
import { moveToWaitlist } from "./waitlist.js";

// ── decision pool (review dashboard) ─────────────────────────────────────────

interface DecisionPoolRow {
  id: number;
  user_id: number;
  name: string | null;
  email: string;
  status: string;
  decision_sent_at: Date | null;
  declined_at: Date | null;
  submitted_at: Date | null;
  avg_score: number | null;
  review_count: number;
}

interface DecisionPool {
  accepted: { unsent: DecisionPoolRow[]; sent: DecisionPoolRow[] };
  rejected: { unsent: DecisionPoolRow[]; sent: DecisionPoolRow[] };
  declined: { manual: DecisionPoolRow[]; expired: DecisionPoolRow[] };
  waitlist: { unsent: DecisionPoolRow[]; sent: DecisionPoolRow[] };
}

async function loadDecisionPoolRows(
  client: Queryable,
  applicationId: number,
  statuses: string[],
): Promise<DecisionPoolRow[]> {
  const { rows } = await client.query(
    `SELECT r.id, r.user_id, u.name, u.email, r.status, r.decision_sent_at,
            r.declined_at, r.submitted_at,
            COALESCE(avg(ar.score), NULL) AS avg_score,
            count(ar.author_id)::int AS review_count
     FROM application_responses r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN applicant_reviews ar ON ar.response_id = r.id
     WHERE r.application_id = $1 AND r.status = ANY($2)
       AND u.account_state = 'active' AND u.anonymized_at IS NULL
       AND u.is_test_account = false
     GROUP BY r.id, u.name, u.email
     ORDER BY r.id`,
    [applicationId, statuses],
  );
  return rows;
}

export async function getDecisionPool(applicationId: number): Promise<DecisionPool> {
  const { rows } = await pool.query(
    `SELECT id FROM applications WHERE id = $1 AND event_key = current_edition()`,
    [applicationId],
  );
  if (!rows[0]) throw new NotFoundError("Application not found");

  const [
    acceptedUns,
    acceptedSent,
    rejectedUns,
    rejectedSent,
    declinedManual,
    declinedExpired,
    waitlistedUns,
    waitlistedSent,
  ] = await Promise.all([
    loadDecisionPoolRows(pool, applicationId, ["accepted_internal"]),
    loadDecisionPoolRows(pool, applicationId, ["accepted"]),
    loadDecisionPoolRows(pool, applicationId, ["rejected_internal"]),
    loadDecisionPoolRows(pool, applicationId, ["rejected"]),
    loadDecisionPoolRows(pool, applicationId, ["declined"]),
    loadDecisionPoolRows(pool, applicationId, ["expired"]),
    loadDecisionPoolRows(pool, applicationId, ["waitlist_internal"]),
    loadDecisionPoolRows(pool, applicationId, ["waitlist"]),
  ]);

  return {
    accepted: { unsent: acceptedUns, sent: acceptedSent },
    rejected: { unsent: rejectedUns, sent: rejectedSent },
    declined: { manual: declinedManual, expired: declinedExpired },
    waitlist: { unsent: waitlistedUns, sent: waitlistedSent },
  };
}

// ── batch operations ─────────────────────────────────────────────────────────

export interface BatchResult {
  processed: number;
  // Per-id failures with their reason. Previously batches silently swallowed
  // these (the "flaky batch" symptom): callers saw a count and couldn't tell
  // which rows were skipped or why. Surfacing them makes batches observable.
  // `code` is the stable, translatable reason; `reason` keeps the English
  // server message for API consumers and logs.
  skipped: BatchSkip[];
}

export interface BatchSkip {
  id: number;
  code: string;
  reason: string;
}

/**
 * Run a per-response operation over a batch in the caller's order (staff send
 * their ranked order, so capacity goes to the rows they put first), one row's
 * business failure never aborts the rest, and every skip carries a stable code.
 * Each row runs in its own transaction, so input order cannot deadlock.
 */
async function runBatch(
  responseIds: number[],
  op: (id: number) => Promise<unknown>,
): Promise<BatchResult> {
  let processed = 0;
  const skipped: BatchSkip[] = [];
  for (const id of responseIds) {
    try {
      await op(id);
      processed++;
    } catch (err) {
      // Only business errors are per-row skips; infrastructure failures
      // (deadlock, timeout, lost connection) must surface as a 5xx.
      if (!(err instanceof AppError)) throw err;
      skipped.push({ id, code: batchSkipCode(err), reason: err.message });
    }
  }
  return { processed, skipped };
}

export async function batchDecide(
  actorId: number,
  responseIds: number[],
  decision: "accepted" | "rejected",
  returnToDraft = false,
  wave?: number,
): Promise<BatchResult> {
  return runBatch(responseIds, (id) => decide(actorId, id, decision, returnToDraft, wave));
}

/** Batch move reviewed responses to the unsent waitlist decision (H13, H14). */
export async function batchMoveToWaitlist(
  actorId: number,
  responseIds: number[],
  wave?: number,
): Promise<BatchResult> {
  return runBatch(responseIds, (id) => moveToWaitlist(actorId, id, wave));
}

/** Batch re-accept declined/rejected/expired responses (M2). */
export async function batchReAccept(actorId: number, responseIds: number[]): Promise<BatchResult> {
  return runBatch(responseIds, (id) => reAccept(actorId, id));
}

/** Batch revoke accepted/confirmed spots → rejected (M2). */
export async function batchRevokeSpots(
  actorId: number,
  responseIds: number[],
): Promise<BatchResult> {
  return runBatch(responseIds, (id) => revokeSpot(actorId, id));
}

const UNSENT_INTERNAL_STATUSES = new Set([
  "accepted_internal",
  "rejected_internal",
  "waitlist_internal",
]);

async function readResponseStatuses(ids: number[]): Promise<Map<number, string>> {
  const statusById = new Map<number, string>();
  if (ids.length === 0) return statusById;
  const { rows } = await pool.query(
    `SELECT id, status FROM application_responses WHERE id = ANY($1::int[])`,
    [ids],
  );
  for (const row of rows) statusById.set(Number(row.id), row.status as string);
  return statusById;
}

type SendEntryOutcome = { sentToken: string | null } | { skip: BatchSkip };

async function sendBatchEntry(
  actorId: number,
  id: number,
  status: string | undefined,
  wave: number | undefined,
): Promise<SendEntryOutcome> {
  if (status === undefined) {
    return { skip: { id, code: ERROR_REASONS.RESPONSE_NOT_FOUND, reason: "not found" } };
  }
  if (!UNSENT_INTERNAL_STATUSES.has(status)) {
    return {
      skip: {
        id,
        code: ERROR_REASONS.RESPONSE_STATUS_CHANGED,
        reason: `nothing to send from status ${status}`,
      },
    };
  }
  const result = await sendDecision(
    actorId,
    id,
    wave === undefined ? undefined : { wave, statuses: [status] },
  );
  return { sentToken: result.confirmationToken };
}

/**
 * Send every still-unsent internal decision in the batch (outbox → sent).
 * Only ever acts on `accepted_internal`/`rejected_internal`/`waitlist_internal` rows — any other
 * status (already sent, already final) is skipped rather than resent, so this
 * can never double-send an email. Explicit re-sends go through
 * `batchResendDecisions` instead (H14).
 */
export async function batchSendDecisions(
  actorId: number,
  responseIds: number[],
  wave?: number,
): Promise<{
  sent: number;
  tokens: Array<{ responseId: number; token: string | null }>;
  skipped: BatchSkip[];
}> {
  const tokens: Array<{ responseId: number; token: string | null }> = [];
  const skipped: BatchSkip[] = [];
  const sorted = [...responseIds].sort((a, b) => a - b);
  const statusById = await readResponseStatuses(sorted);
  for (const id of sorted) {
    try {
      const outcome = await sendBatchEntry(actorId, id, statusById.get(id), wave);
      if ("skip" in outcome) skipped.push(outcome.skip);
      else tokens.push({ responseId: id, token: outcome.sentToken });
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      skipped.push({ id, code: batchSkipCode(err), reason: err.message });
    }
  }
  return { sent: tokens.length, tokens, skipped };
}

/** Explicitly re-send an already-sent decision (accepted/rejected/expired) for each id in the batch (H14/H15). */
export async function batchResendDecisions(
  actorId: number,
  responseIds: number[],
): Promise<BatchResult> {
  return runBatch(responseIds, (id) => resendDecision(actorId, id));
}

export async function batchRevertDecisions(
  actorId: number,
  responseIds: number[],
  newDecision: "accepted" | "rejected" | "review",
  returnToDraft = false,
): Promise<BatchResult> {
  return runBatch(responseIds, (id) => revertDecision(actorId, id, newDecision, returnToDraft));
}

// ── confirm link retrieval (H15) ────────────────────────────────────────────

export async function getConfirmLink(
  responseId: number,
): Promise<{ token: string; expiresAt: Date } | null> {
  const { rows } = await pool.query(
    `SELECT t.token, t.expires_at
     FROM application_responses r
     JOIN email_verification_tokens t ON t.id = r.confirmation_token_id
     JOIN applications a ON a.id = r.application_id
     WHERE r.id = $1 AND r.status = 'accepted' AND t.type = 'spot_confirmation'
       AND a.event_key = current_edition()
       AND t.used_at IS NULL AND t.expires_at > now() AND t.user_id = r.user_id
       AND EXISTS (
         SELECT 1 FROM users u
          WHERE u.id = r.user_id AND u.is_test_account = false
            AND lower(u.email) = lower(t.email)
       )
     ORDER BY t.id DESC LIMIT 1`,
    [responseId],
  );
  if (!rows[0]) return null;
  return { token: rows[0].token, expiresAt: rows[0].expires_at };
}

/** Batch return responses to their owners as drafts (H12, H14). */
export async function batchReturnToDraft(
  actorId: number,
  responseIds: number[],
  input: { allow_resubmit_after_close: boolean; auto_accept_on_resubmit: boolean },
): Promise<BatchResult> {
  return runBatch(responseIds, (id) => returnToDraft(actorId, id, input));
}
