import { pool } from "../../db/pool.js";
import { ForbiddenError } from "../../lib/errors.js";
import { currentEventKey } from "../event/context.js";
import { attendanceKind } from "../identity/attendance.js";
import { offeredRsvps } from "./service.js";

/**
 * Company members see each other's RSVPs, read-only (H43, H55). Being linked to
 * the company is the only grant, so sponsors:manage alone does not open it, and
 * no dietary or health data is part of the view.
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
  const [eventKey, viewer, { rows }] = await Promise.all([
    currentEventKey(pool),
    pool.query<{ language: "es" | "gl" | "en" }>(`SELECT language FROM users WHERE id = $1`, [
      actorId,
    ]),
    pool.query<{ id: number; name: string | null; surname: string | null }>(
      `SELECT u.id, u.name, u.surname
         FROM sponsors s JOIN users u ON u.id = s.user_id
        WHERE s.enterprise_id = $1 AND u.account_state = 'active' AND u.anonymized_at IS NULL
        ORDER BY u.surname NULLS LAST, u.name NULLS LAST, u.id`,
      [enterpriseId],
    ),
  ]);
  const language = viewer.rows[0]?.language ?? "en";
  const members = await Promise.all(
    rows.map(async (row) => {
      const kind = await attendanceKind(pool, row.id);
      const offered = await offeredRsvps(pool, row.id, kind, eventKey, language);
      return {
        userId: row.id,
        name: row.name,
        surname: row.surname,
        items: offered.map(({ activityId, name, date, startsAt, isMeal, answer }) => ({
          activityId,
          name,
          date,
          startsAt,
          isMeal,
          answer,
        })),
      };
    }),
  );
  return { members };
}
