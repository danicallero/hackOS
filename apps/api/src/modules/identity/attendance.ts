import type { AttendanceKind } from "@hackos/shared/onboarding";
import { pool, type Queryable } from "../../db/pool.js";

/** Participant evidence wins over mentor, sponsor and staff evidence. */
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

// H7: once any application of the CURRENT edition (not the viewed one: the
// profile is global) has been accepted, a participant can no longer
// self-edit identity/logistics fields (name, shirt size, dietary info) —
// they're on the badge/certificate and drive shirt orders/catering headcounts
// already committed to. Staff can still fix these via PATCH /api/users/:id.
export async function hasAcceptedApplication(db: Queryable, userId: number): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1 FROM application_responses r
       JOIN applications a ON a.id = r.application_id
       WHERE r.user_id = $1
         AND r.status IN ('accepted_internal', 'accepted', 'confirmed')
         AND a.event_key = COALESCE((SELECT event_key FROM event_config WHERE id = 1), 'default')
       LIMIT 1`,
    [userId],
  );
  return rows.length > 0;
}
