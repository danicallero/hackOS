import type pg from "pg";
import { withTransaction } from "../../db/pool.js";
import { audit, auditMany } from "../../lib/audit.js";
import { ConflictError } from "../../lib/errors.js";
import { requireApplication } from "./forms.js";
import type { ResponseRow } from "./types.js";

export async function createDecisionWave(
  actorId: number,
  applicationId: number,
  activeWave: number,
) {
  return withTransaction(async (client) => {
    await requireApplication(client, applicationId);
    const { rows } = await client.query<{ active_decision_wave: number }>(
      `UPDATE applications SET active_decision_wave = last_decision_wave + 1
        WHERE id = $1 AND active_decision_wave = $2
        RETURNING active_decision_wave`,
      [applicationId, activeWave],
    );
    const wave = rows[0]?.active_decision_wave;
    if (!wave) throw new ConflictError("The active decision wave changed");
    await audit(client, {
      actorId,
      entityType: "application",
      entityId: applicationId,
      action: "decision_wave_created",
      before: { active_decision_wave: activeWave },
      after: { active_decision_wave: wave },
    });
    return { active_decision_wave: wave };
  });
}

export async function activateDecisionWave(
  actorId: number,
  applicationId: number,
  wave: number,
  expectedActiveWave: number,
) {
  return withTransaction(async (client) => {
    await requireApplication(client, applicationId);
    const {
      rows: [form],
    } = await client.query<{ active_decision_wave: number; last_decision_wave: number }>(
      "SELECT active_decision_wave FROM applications WHERE id = $1 FOR UPDATE",
      [applicationId],
    );
    if (!form || form.active_decision_wave !== expectedActiveWave) {
      throw new ConflictError("The active decision wave changed");
    }
    if (wave === form.active_decision_wave) return { active_decision_wave: wave };
    const result = await client.query(
      `UPDATE applications SET active_decision_wave = $2
        WHERE id = $1 AND $2 <= last_decision_wave AND EXISTS (
          SELECT 1 FROM application_responses r JOIN users u ON u.id = r.user_id
           WHERE r.application_id = $1 AND r.decision_wave = $2
             AND r.status IN ('accepted_internal', 'rejected_internal', 'waitlist_internal')
             AND r.decision_sent_at IS NULL AND u.account_state = 'active'
             AND u.anonymized_at IS NULL AND NOT u.is_test_account
        )`,
      [applicationId, wave],
    );
    if (!result.rowCount) throw new ConflictError("The destination wave has no pending decisions");
    await audit(client, {
      actorId,
      entityType: "application",
      entityId: applicationId,
      action: "decision_wave_activated",
      before: { active_decision_wave: expectedActiveWave },
      after: { active_decision_wave: wave },
    });
    return { active_decision_wave: wave };
  });
}

export async function moveDecisionWave(
  actorId: number,
  applicationId: number,
  responseIds: number[],
  fromWave: number,
  toWave: number,
) {
  return withTransaction(async (client) => {
    const form = await requireApplication(client, applicationId);
    if (toWave === fromWave || toWave > form.last_decision_wave) {
      throw new ConflictError("Choose a different existing decision wave");
    }
    const ids = [...new Set(responseIds)];
    const { rows } = await client.query<{ id: number }>(
      `WITH candidates AS (
         SELECT r.id FROM application_responses r JOIN users u ON u.id = r.user_id
          WHERE r.application_id = $1 AND r.id = ANY($2::integer[]) AND r.decision_wave = $3
            AND r.status IN ('accepted_internal', 'rejected_internal', 'waitlist_internal')
            AND r.decision_sent_at IS NULL AND u.account_state = 'active'
            AND u.anonymized_at IS NULL AND NOT u.is_test_account
          ORDER BY r.id FOR UPDATE OF r
       )
       UPDATE application_responses r SET decision_wave = $4
        FROM candidates WHERE r.id = candidates.id RETURNING r.id`,
      [applicationId, ids, fromWave, toWave],
    );
    if (rows.length !== ids.length) {
      throw new ConflictError("Some decisions moved or are no longer awaiting communication");
    }
    // Serialize destination validation with the final send, after locking the
    // responses so sends and moves acquire locks in the same order (H14).
    const {
      rows: [lockedForm],
    } = await client.query<{ active_decision_wave: number }>(
      "SELECT active_decision_wave FROM applications WHERE id = $1 FOR UPDATE",
      [applicationId],
    );
    if (toWave !== lockedForm?.active_decision_wave) {
      const pending = await client.query(
        `SELECT 1 FROM application_responses
          WHERE application_id = $1 AND decision_wave = $2 AND NOT (id = ANY($3::integer[]))
            AND status IN ('accepted_internal', 'rejected_internal', 'waitlist_internal')
            AND decision_sent_at IS NULL
          LIMIT 1`,
        [applicationId, toWave, ids],
      );
      if (!pending.rowCount)
        throw new ConflictError("The destination wave has no pending decisions");
    }

    await auditMany(
      client,
      rows.map(({ id }) => ({
        actorId,
        entityType: "application_response",
        entityId: id,
        action: "decision_wave_moved",
        before: { decision_wave: fromWave },
        after: { decision_wave: toWave },
      })),
    );
    return { processed: rows.length };
  });
}

/**
 * H14: place a response that just got an internal decision in an earlier wave
 * instead of the active one. The caller holds the application row lock.
 */
export async function placeInDecisionWave(
  client: pg.PoolClient,
  app: { id: number; active_decision_wave: number; last_decision_wave: number },
  responseId: number,
  wave: number | undefined,
): Promise<ResponseRow | null> {
  if (wave === undefined || wave === app.active_decision_wave) return null;
  if (wave > app.last_decision_wave) throw new ConflictError("Choose an existing decision wave");
  const pending = await client.query(
    `SELECT 1 FROM application_responses
      WHERE application_id = $1 AND decision_wave = $2 AND id <> $3
        AND status IN ('accepted_internal', 'rejected_internal', 'waitlist_internal')
        AND decision_sent_at IS NULL
      LIMIT 1`,
    [app.id, wave, responseId],
  );
  if (!pending.rowCount) throw new ConflictError("The destination wave has no pending decisions");
  const { rows } = await client.query(
    "UPDATE application_responses SET decision_wave = $2 WHERE id = $1 RETURNING *",
    [responseId, wave],
  );
  return rows[0] as ResponseRow;
}

/**
 * H14: discard the active wave when nothing is pending in it. The previous wave
 * with pending decisions becomes active again and the wave number is released
 * for the next "new wave" (never below a number already used by a sent decision).
 */
export async function deleteDecisionWave(
  actorId: number,
  applicationId: number,
  wave: number,
  expectedActiveWave: number,
) {
  return withTransaction(async (client) => {
    await requireApplication(client, applicationId);
    const {
      rows: [form],
    } = await client.query<{ active_decision_wave: number }>(
      "SELECT active_decision_wave FROM applications WHERE id = $1 FOR UPDATE",
      [applicationId],
    );
    if (!form || form.active_decision_wave !== expectedActiveWave) {
      throw new ConflictError("The active decision wave changed");
    }
    if (wave !== form.active_decision_wave) {
      throw new ConflictError("Only the active decision wave can be deleted");
    }
    const pending = `r.application_id = $1 AND r.status IN ('accepted_internal', 'rejected_internal', 'waitlist_internal') AND r.decision_sent_at IS NULL`;
    const inWave = await client.query(
      `SELECT 1 FROM application_responses r WHERE ${pending} AND r.decision_wave = $2 LIMIT 1`,
      [applicationId, wave],
    );
    if (inWave.rowCount) throw new ConflictError("The decision wave still has pending decisions");
    const {
      rows: [fallback],
    } = await client.query<{ wave: number }>(
      `SELECT max(r.decision_wave) AS wave FROM application_responses r
        WHERE ${pending} AND r.decision_wave < $2`,
      [applicationId, wave],
    );
    if (!fallback?.wave) throw new ConflictError("There is no earlier wave to return to");
    await client.query("UPDATE applications SET active_decision_wave = $2 WHERE id = $1", [
      applicationId,
      fallback.wave,
    ]);
    // Release the number: the counter only needs to cover waves still referenced.
    await client.query(
      `UPDATE applications SET last_decision_wave = GREATEST(
           active_decision_wave,
           COALESCE((SELECT max(decision_wave) FROM application_responses WHERE application_id = $1), 1)
         ) WHERE id = $1`,
      [applicationId],
    );
    await audit(client, {
      actorId,
      entityType: "application",
      entityId: applicationId,
      action: "decision_wave_deleted",
      before: { active_decision_wave: wave },
      after: { active_decision_wave: fallback.wave },
    });
    return { active_decision_wave: fallback.wave };
  });
}
