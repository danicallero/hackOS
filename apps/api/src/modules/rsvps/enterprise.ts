import { pool } from "../../db/pool.js";
import { ForbiddenError } from "../../lib/errors.js";
import { currentEventKey } from "../event/context.js";
import { type OfferedPerson, withAnswers } from "./asked-people.js";

/**
 * Company members' RSVPs, read-only (H43, H55): a member sees their own
 * company through the link alone, so sponsors:manage alone does not open it.
 * No dietary or health data is part of it.
 */

async function assertBelongs(userId: number, enterpriseId: number) {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM sponsors WHERE user_id = $1 AND enterprise_id = $2`,
    [userId, enterpriseId],
  );
  if (!rowCount)
    throw new ForbiddenError("Only this company's members can see its RSVPs", {
      code: "not_enterprise_member",
      enterpriseId,
    });
}

export async function enterpriseRsvps(actorId: number, enterpriseId: number) {
  await assertBelongs(actorId, enterpriseId);
  const eventKey = await currentEventKey(pool);
  const { rows } = await pool.query<OfferedPerson>(
    `SELECT u.id AS "userId", u.name, u.surname, k.kind
       FROM sponsors s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN event_attendance_kinds k ON k.user_id = u.id AND k.event_key = $2
      WHERE s.enterprise_id = $1
        AND u.account_state = 'active' AND u.anonymized_at IS NULL
      ORDER BY u.surname NULLS LAST, u.name NULLS LAST, u.id`,
    [enterpriseId, eventKey],
  );
  const members = await withAnswers(actorId, rows, eventKey);
  return { members: members.map(({ kind: _kind, ...member }) => member) };
}
