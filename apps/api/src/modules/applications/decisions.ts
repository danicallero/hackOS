import type pg from "pg";

import { pool, withTransaction } from "../../db/pool.js";

import { audit } from "../../lib/audit.js";

import { ConflictError, NotFoundError } from "../../runtime/errors.js";

import { lockRoleGraph } from "../access/role-authority.js";

import { reconcileTicketAccess } from "../wallet/tickets.js";
import { batchSkipCode } from "./batch-skip.js";
import {
  enqueueDecisionEmailRow,
  enqueueDecisionNotificationRows,
  issueConfirmationToken,
  loadUserComms,
  sendOne,
} from "./decision-delivery.js";
import { placeInDecisionWave } from "./decision-waves.js";
import { requireApplication } from "./forms.js";
import {
  assertCapacityAvailable,
  invalidateConfirmationToken,
  lockResponse,
  pushTicketVoid,
  revokeApplicationGrantedRoles,
} from "./internal.js";
import type { ApplicationRow, ResponseRow } from "./types.js";

/** plan/07 §2: the form row lock serializes capacity checks. */
async function lockApplication(
  client: pg.PoolClient,
  applicationId: number,
): Promise<ApplicationRow> {
  const { rows } = await client.query(`SELECT * FROM applications WHERE id = $1 FOR UPDATE`, [
    applicationId,
  ]);
  if (!rows[0]) throw new NotFoundError("Application not found");
  return rows[0] as ApplicationRow;
}

// H14

export async function decide(
  actorId: number,
  responseId: number,
  decision: "accepted" | "rejected",
  returnToDraft = false,
  wave?: number,
): Promise<ResponseRow> {
  if (returnToDraft && decision !== "rejected") {
    throw new ConflictError("Only a rejection can return the response as a draft");
  }
  return withTransaction(async (client) => {
    const resp = await lockResponse(client, responseId, actorId);
    const { rows: appRows } = await client.query(
      `SELECT * FROM applications WHERE id = $1 FOR UPDATE`,
      [resp.application_id],
    );
    const app = appRows[0] as ApplicationRow;

    // H14: a waitlisted response can be decided when a place frees up.
    if (
      resp.status !== "review" &&
      resp.status !== "waitlist" &&
      resp.status !== "waitlist_internal"
    ) {
      throw new ConflictError("Only reviewed responses can be decided", { status: resp.status });
    }

    if (decision === "accepted" && app.capacity != null) {
      await assertCapacityAvailable(client, resp.application_id, app.capacity);
    }

    const internalStatus = decision === "accepted" ? "accepted_internal" : "rejected_internal";
    const updated = await client.query(
      `UPDATE application_responses
          SET status = $2, return_on_send = $3, decision_sent_at = NULL
        WHERE id = $1 RETURNING *`,
      [responseId, internalStatus, returnToDraft],
    );
    await audit(client, {
      actorId,
      entityType: "application_response",
      entityId: responseId,
      action: `decided_${decision}`,
      before: { status: resp.status },
      after: {
        status: internalStatus,
        decision_sent_at: null,
        ...(returnToDraft ? { return_on_send: true } : {}),
      },
      reason: "internal decision (unsent)",
    });
    return (await placeInDecisionWave(client, app, responseId, wave)) ?? updated.rows[0];
  });
}

/** H14 */
export async function setRejectionReason(
  actorId: number,
  responseId: number,
  reason: string | null,
): Promise<ResponseRow> {
  const next = reason?.trim() || null;
  return withTransaction(async (client) => {
    const resp = await lockResponse(client, responseId, actorId);
    if (resp.status !== "rejected_internal") {
      throw new ConflictError("Only an unsent internal rejection can have its reason edited", {
        status: resp.status,
      });
    }
    const updated = await client.query(
      `UPDATE application_responses SET rejection_reason = $2 WHERE id = $1 RETURNING *`,
      [responseId, next],
    );
    await audit(client, {
      actorId,
      entityType: "application_response",
      entityId: responseId,
      action: "rejection_reason_updated",
      before: { rejection_reason: resp.rejection_reason },
      after: { rejection_reason: next },
    });
    return updated.rows[0];
  });
}

const REVERTABLE_TO_REVIEW = new Set([
  "accepted_internal",
  "rejected_internal",
  "accepted",
  "rejected",
  "waitlist",
  "waitlist_internal",
]);

const REVERTABLE_TO_INTERNAL = new Set([
  "accepted_internal",
  "rejected_internal",
  "accepted",
  "rejected",
]);

async function revertToReview(
  client: pg.PoolClient,
  actorId: number,
  resp: ResponseRow,
): Promise<ResponseRow> {
  if (!REVERTABLE_TO_REVIEW.has(resp.status)) {
    throw new ConflictError("Only decided responses can be reverted to review", {
      status: resp.status,
    });
  }
  if (resp.confirmation_token_id) {
    await invalidateConfirmationToken(client, resp.confirmation_token_id);
  }
  const updated = await client.query(
    `UPDATE application_responses
     SET status = 'review', decision_sent_at = NULL, confirmation_token_id = NULL,
         confirmed_at = NULL, declined_at = NULL, rejection_reason = NULL,
         return_on_send = false
     WHERE id = $1 RETURNING *`,
    [resp.id],
  );
  await audit(client, {
    actorId,
    entityType: "application_response",
    entityId: resp.id,
    action: "reverted_to_review",
    before: { status: resp.status },
    after: { status: "review" },
  });
  return updated.rows[0];
}

// H14
async function toggleReturnOnSend(
  client: pg.PoolClient,
  actorId: number,
  resp: ResponseRow,
  returnToDraft: boolean,
): Promise<ResponseRow> {
  const toggled = await client.query(
    `UPDATE application_responses SET return_on_send = $2 WHERE id = $1 RETURNING *`,
    [resp.id, returnToDraft],
  );
  await audit(client, {
    actorId,
    entityType: "application_response",
    entityId: resp.id,
    action: "reverted_to_rejected",
    before: { status: resp.status, return_on_send: resp.return_on_send },
    after: { status: resp.status, return_on_send: returnToDraft },
  });
  return toggled.rows[0];
}

async function assertRevertedAcceptFits(client: pg.PoolClient, resp: ResponseRow): Promise<void> {
  const { rows: appRows } = await client.query(
    `SELECT * FROM applications WHERE id = $1 FOR UPDATE`,
    [resp.application_id],
  );
  const app = appRows[0] as ApplicationRow;
  if (app.capacity != null) {
    await assertCapacityAvailable(client, resp.application_id, app.capacity, resp.id);
  }
}

/** Reverting an already sent decision un-sends it, so staff can re-decide before sending again. */
async function revertToInternalDecision(
  client: pg.PoolClient,
  actorId: number,
  resp: ResponseRow,
  newDecision: "accepted" | "rejected",
  returnToDraft: boolean,
): Promise<ResponseRow> {
  if (!REVERTABLE_TO_INTERNAL.has(resp.status)) {
    throw new ConflictError("Only a decided response can be reverted to an internal decision", {
      status: resp.status,
    });
  }
  const newInternalStatus = newDecision === "accepted" ? "accepted_internal" : "rejected_internal";
  if (resp.status === newInternalStatus) {
    if (resp.return_on_send === returnToDraft) return resp;
    return toggleReturnOnSend(client, actorId, resp, returnToDraft);
  }
  if (newDecision === "accepted") await assertRevertedAcceptFits(client, resp);

  if (resp.confirmation_token_id) {
    await invalidateConfirmationToken(client, resp.confirmation_token_id);
  }
  const updated = await client.query(
    `UPDATE application_responses
       SET status = $2, decision_sent_at = NULL, confirmation_token_id = NULL,
           confirmed_at = NULL, declined_at = NULL, rejection_reason = NULL,
           return_on_send = $3
     WHERE id = $1 RETURNING *`,
    [resp.id, newInternalStatus, returnToDraft],
  );
  await audit(client, {
    actorId,
    entityType: "application_response",
    entityId: resp.id,
    action: `reverted_to_${newDecision}`,
    before: { status: resp.status },
    after: {
      status: newInternalStatus,
      ...(returnToDraft ? { return_on_send: true } : {}),
    },
  });
  return updated.rows[0];
}

/**
 * H14: reverting to accepted re-checks capacity. An accepted response can still hold the role an
 * auto-accept return kept (H12); taking the decision back takes the role too.
 */
export async function revertDecision(
  actorId: number,
  responseId: number,
  newDecision: "accepted" | "rejected" | "review",
  returnToDraft = false,
): Promise<ResponseRow> {
  if (returnToDraft && newDecision !== "rejected") {
    throw new ConflictError("Only a rejection can return the response as a draft");
  }
  let voidedPassIds: number[] = [];
  const reverted = await withTransaction(async (client) => {
    await lockRoleGraph(client);
    const resp = await lockResponse(client, responseId, actorId);
    const response =
      newDecision === "review"
        ? await revertToReview(client, actorId, resp)
        : await revertToInternalDecision(client, actorId, resp, newDecision, returnToDraft);
    await revokeApplicationGrantedRoles(client, resp.user_id, resp.application_id, actorId);
    voidedPassIds = (await reconcileTicketAccess(client, resp.user_id)).voidedPassIds;
    return response;
  });
  await pushTicketVoid(reverted.user_id, voidedPassIds);
  return reverted;
}

export async function sendDecision(
  actorId: number,
  responseId: number,
  expected?: { wave: number; statuses: string[] },
): Promise<{ response: ResponseRow; confirmationToken: string | null }> {
  return withTransaction(async (client) => {
    const resp = await lockResponse(client, responseId, actorId);
    if (
      expected &&
      (resp.decision_wave !== expected.wave || !expected.statuses.includes(resp.status))
    ) {
      throw new ConflictError("The decision wave or outcome changed before sending");
    }
    if (
      resp.status !== "accepted_internal" &&
      resp.status !== "rejected_internal" &&
      resp.status !== "waitlist_internal"
    ) {
      throw new ConflictError("Only internal decisions can be sent", {
        status: resp.status,
      });
    }
    if (resp.decision_sent_at) {
      throw new ConflictError("Decision already sent", { code: "already_sent" });
    }
    const app = await lockApplication(client, resp.application_id);
    const token = await sendOne(client, actorId, resp, app);
    if (resp.decision_wave === app.active_decision_wave) {
      // Sending the last pending decision of the active wave: fall back to the
      // latest wave that still has pending decisions, and only start a new one
      // when nothing is left (H14).
      const completed = await client.query<{ active_decision_wave: number }>(
        `WITH pending AS (
           SELECT decision_wave FROM application_responses
            WHERE application_id = $1
              AND status IN ('accepted_internal', 'rejected_internal', 'waitlist_internal')
              AND decision_sent_at IS NULL
         )
         UPDATE applications SET active_decision_wave = COALESCE(
             (SELECT max(decision_wave) FROM pending), last_decision_wave + 1)
          WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM pending WHERE decision_wave = $2)
          RETURNING active_decision_wave`,
        [app.id, app.active_decision_wave],
      );
      if (completed.rowCount) {
        await audit(client, {
          actorId,
          entityType: "application",
          entityId: app.id,
          action: "decision_wave_completed",
          before: { active_decision_wave: app.active_decision_wave },
          after: { active_decision_wave: completed.rows[0]?.active_decision_wave },
        });
      }
    }
    const { rows } = await client.query(`SELECT * FROM application_responses WHERE id = $1`, [
      responseId,
    ]);
    return { response: rows[0], confirmationToken: token };
  });
}

export async function sendDecisionsBatch(
  actorId: number,
  applicationId: number,
  include: { accepted: boolean; rejected: boolean; waitlisted: boolean; wave?: number },
): Promise<{
  sent: number;
  tokens: Array<{ responseId: number; token: string | null }>;
  skipped: Array<{ id: number; code: string; reason: string }>;
}> {
  // Without this a mistyped or removed application looks like a successful empty batch.
  const form = await requireApplication(pool, applicationId);
  const wave = include.wave ?? form.active_decision_wave;
  if (wave > form.last_decision_wave) throw new NotFoundError("Decision wave not found");

  // No response locks while discovering the batch: sendDecision() locks the user before the response,
  // so an account entering removal_pending is skipped instead of getting a decision or an email.
  const statuses = [
    ...(include.accepted ? ["accepted_internal"] : []),
    ...(include.rejected ? ["rejected_internal"] : []),
    ...(include.waitlisted ? ["waitlist_internal"] : []),
  ];
  const { rows } = await pool.query(
    `SELECT r.id FROM application_responses r
       JOIN users u ON u.id = r.user_id
      WHERE r.application_id = $1 AND u.account_state = 'active'
        AND u.anonymized_at IS NULL AND u.is_test_account = false
        AND r.status = ANY($2) AND r.decision_sent_at IS NULL AND r.decision_wave = $3
      ORDER BY r.id`,
    [applicationId, statuses, wave],
  );
  const tokens: Array<{ responseId: number; token: string | null }> = [];
  const skipped: Array<{ id: number; code: string; reason: string }> = [];
  for (const row of rows as Array<{ id: number }>) {
    try {
      const result = await sendDecision(actorId, Number(row.id), { wave, statuses });
      tokens.push({ responseId: Number(row.id), token: result.confirmationToken });
    } catch (err) {
      if (err instanceof NotFoundError) {
        // The target can enter removal_pending, or be removed, after the candidate read.
        continue;
      }
      if (err instanceof ConflictError) {
        // Another staff member sent or reverted this row after the candidate
        // read. Report it instead of failing the rows still to send (H14).
        skipped.push({ id: Number(row.id), code: batchSkipCode(err), reason: err.message });
        continue;
      }
      throw err;
    }
  }
  return { sent: tokens.length, tokens, skipped };
}

/**
 * H14/H15: for expired this is the second chance. Always an explicit, single-response action:
 * resending as a side effect of sending unsent decisions once mailed rejections twice.
 */
export async function resendDecision(
  actorId: number,
  responseId: number,
): Promise<{ response: ResponseRow; confirmationToken: string | null }> {
  return withTransaction(async (client) => {
    const resp = await lockResponse(client, responseId, actorId);

    if (resp.status === "rejected") {
      const app = await requireApplication(client, resp.application_id);
      const user = await loadUserComms(client, resp.user_id);
      await client.query(
        `UPDATE application_responses SET decision_sent_at = now() WHERE id = $1`,
        [resp.id],
      );
      await enqueueDecisionEmailRow(
        client,
        resp.user_id,
        user,
        app,
        "rejected",
        null,
        resp.rejection_reason,
      );
      await audit(client, {
        actorId,
        entityType: "application_response",
        entityId: resp.id,
        action: "decision_resent",
        before: { status: "rejected" },
        after: { status: "rejected" },
      });
      return { response: resp, confirmationToken: null };
    }

    if (resp.status !== "accepted" && resp.status !== "expired") {
      throw new ConflictError("Only accepted, rejected, or expired responses can be resent", {
        status: resp.status,
      });
    }
    const app = await lockApplication(client, resp.application_id);
    // H15: an expired spot stopped counting towards capacity, so taking it back re-checks it.
    if (resp.status === "expired" && app.capacity != null) {
      await assertCapacityAvailable(client, resp.application_id, app.capacity);
    }
    const user = await loadUserComms(client, resp.user_id);
    const token = await issueConfirmationToken(client, resp, app, user.email);
    await client.query(
      `UPDATE application_responses SET status = 'accepted', decision_sent_at = now() WHERE id = $1`,
      [responseId],
    );
    await enqueueDecisionEmailRow(client, resp.user_id, user, app, "accepted", token);
    await audit(client, {
      actorId,
      entityType: "application_response",
      entityId: responseId,
      action: "decision_resent",
      before: { status: resp.status },
      after: { status: "accepted" },
    });
    const { rows } = await client.query(`SELECT * FROM application_responses WHERE id = $1`, [
      responseId,
    ]);
    return { response: rows[0], confirmationToken: token };
  });
}

/** Re-checks capacity. */
export async function reAccept(
  actorId: number,
  responseId: number,
): Promise<{ response: ResponseRow; confirmationToken: string | null }> {
  return withTransaction(async (client) => {
    const resp = await lockResponse(client, responseId, actorId);
    if (resp.status !== "declined" && resp.status !== "rejected" && resp.status !== "expired") {
      throw new ConflictError("Only declined, rejected, or expired responses can be re-accepted", {
        status: resp.status,
      });
    }

    // plan/07 §2: the same form lock as decide and revert.
    const app = await lockApplication(client, resp.application_id);

    if (app.capacity != null) {
      await assertCapacityAvailable(client, resp.application_id, app.capacity);
    }

    const user = await loadUserComms(client, resp.user_id);
    const token = await issueConfirmationToken(client, resp, app, user.email);

    await client.query(
      `UPDATE application_responses
       SET status = 'accepted', decision_sent_at = now(), confirmed_at = NULL, declined_at = NULL,
           rejection_reason = NULL
       WHERE id = $1`,
      [resp.id],
    );

    await enqueueDecisionNotificationRows(client, resp.user_id, user, app, "accepted", token);

    await audit(client, {
      actorId,
      entityType: "application_response",
      entityId: resp.id,
      action: "re_accepted",
      before: { status: resp.status },
      after: { status: "accepted" },
    });

    const { rows } = await client.query(`SELECT * FROM application_responses WHERE id = $1`, [
      responseId,
    ]);
    return { response: rows[0], confirmationToken: token };
  });
}

/** Works after the participant confirmed. Dietary data is kept so a re-accept does not lose it. */
export async function revokeSpot(actorId: number, responseId: number): Promise<ResponseRow> {
  let voidedPassIds: number[] = [];
  const result = await withTransaction(async (client) => {
    await lockRoleGraph(client);
    const resp = await lockResponse(client, responseId, actorId);
    if (resp.status !== "accepted" && resp.status !== "confirmed") {
      throw new ConflictError("Only accepted or confirmed spots can be revoked", {
        status: resp.status,
      });
    }
    const app = await requireApplication(client, resp.application_id);

    if (resp.confirmation_token_id) {
      await invalidateConfirmationToken(client, resp.confirmation_token_id);
    }
    const updated = await client.query(
      `UPDATE application_responses
       SET status = 'rejected', decision_sent_at = now(),
           confirmation_token_id = NULL, confirmed_at = NULL, declined_at = NULL
       WHERE id = $1 RETURNING *`,
      [responseId],
    );
    const user = await loadUserComms(client, resp.user_id);
    await enqueueDecisionEmailRow(client, resp.user_id, user, app, "rejected", null);

    await audit(client, {
      actorId,
      entityType: "application_response",
      entityId: responseId,
      action: "spot_revoked",
      before: { status: resp.status },
      after: { status: "rejected" },
      reason: resp.status === "confirmed" ? "revoked after confirmation" : "revoked before confirm",
    });

    // An accepted response can still hold application-granted roles after an auto-accept return. Revoke
    // those before reconciling the ticket, so another role or confirmed response still grants access.
    await revokeApplicationGrantedRoles(client, resp.user_id, resp.application_id, actorId);
    voidedPassIds = (await reconcileTicketAccess(client, resp.user_id)).voidedPassIds;
    return updated.rows[0] as ResponseRow;
  });
  await pushTicketVoid(result.user_id, voidedPassIds);
  return result;
}
