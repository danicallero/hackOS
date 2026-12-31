import type { AttendanceKind } from "@hackos/shared/onboarding";
import { pool, type Queryable } from "../../db/pool.js";

/** H8: the role held in the edition decides; participant wins over mentor, sponsor and staff. */
export async function attendanceKind(
  db: Queryable = pool,
  userId: number,
): Promise<AttendanceKind | null> {
  const { rows } = await db.query<{ kind: AttendanceKind | null }>(
    `SELECT kind FROM event_attendance_kinds WHERE user_id = $1
       AND event_key = current_edition()`,
    [userId],
  );
  return rows[0]?.kind ?? null;
}

// H7: accepted name, shirt size and dietary data already drive badges, certificates and orders.
// Checked against the current edition, not the viewed one, because the profile is global.
export async function hasAcceptedApplication(db: Queryable, userId: number): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1 FROM application_responses r
       JOIN applications a ON a.id = r.application_id
       JOIN editions e ON e.event_key = a.event_key AND e.is_current
       WHERE r.user_id = $1
         AND r.status IN ('accepted_internal', 'accepted', 'confirmed')
       LIMIT 1`,
    [userId],
  );
  return rows.length > 0;
}
