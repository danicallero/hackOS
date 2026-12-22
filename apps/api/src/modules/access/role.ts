import type { Queryable } from "../../db/pool.js";
import { auditMany } from "../../lib/audit.js";
import { ConflictError } from "../../runtime/errors.js";

const ATTENDEE_ROLE_NAMES = { mentor: "Mentor", participant: "Participant" } as const;

export interface EffectiveRole {
  name: string;
}

export function highestVisibleRoleNameSql(userRef: string): string {
  return `(SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = ${userRef} AND (ur.event_key IS NULL OR ur.event_key = current_edition()) AND r.is_visible AND r.deleted_at IS NULL
    ORDER BY r.position DESC LIMIT 1)`;
}

/**
 * H8's actual "public role" concept: the user's highest-position role among
 * their assigned roles that is marked `is_visible` — or null if they hold no
 * visible role at all. Every consumer that used to switch on the fixed
 * DerivedRole enum (or its badge_category successor) now resolves through
 * this (or its thin wrapper getHighestVisibleRoleName below) instead of
 * guessing from capabilities/relationship tables and a stale
 * applications.type snapshot.
 */
export async function getEffectiveRole(
  db: Queryable,
  userId: number,
): Promise<EffectiveRole | null> {
  const { rows } = await db.query(`SELECT ${highestVisibleRoleNameSql("$1")} AS name`, [userId]);
  const row = rows[0] as { name: string } | undefined;
  if (!row?.name) return null;
  return { name: row.name };
}

/** H59 */
export async function mentorOrParticipantType(
  db: Queryable,
  userId: number,
): Promise<"mentor" | "participant" | null> {
  const { rows: activeRows } = await db.query(
    `SELECT 1 FROM users WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
    [userId],
  );
  if (!activeRows[0]) return null;
  const effective = await getEffectiveRole(db, userId);
  if (effective?.name === ATTENDEE_ROLE_NAMES.mentor) return "mentor";
  if (effective?.name === ATTENDEE_ROLE_NAMES.participant) return "participant";
  return null;
}

/** H8 */
export async function getHighestVisibleRoleName(
  db: Queryable,
  userId: number,
): Promise<string | null> {
  const effective = await getEffectiveRole(db, userId);
  return effective?.name ?? null;
}

export interface AssignedRoleSummary {
  id: number;
  name: string;
  position: number;
  isVisible: boolean;
  eventAccess: boolean;
}

export async function getAssignedRoles(
  db: Queryable,
  userId: number,
): Promise<AssignedRoleSummary[]> {
  const { rows } = await db.query(
    `SELECT r.id, r.name, r.position, r.is_visible, r.event_access
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = $1 AND r.deleted_at IS NULL
        AND (ur.event_key IS NULL OR ur.event_key = current_edition())
      ORDER BY r.position DESC`,
    [userId],
  );
  return rows.map(
    (r: {
      id: number;
      name: string;
      position: number;
      is_visible: boolean;
      event_access: boolean;
    }) => ({
      id: r.id,
      name: r.name,
      position: r.position,
      isVisible: r.is_visible,
      eventAccess: r.event_access,
    }),
  );
}

/** H55 */
export async function computeMembershipFlags(
  db: Queryable,
  userId: number,
): Promise<{
  isEnterpriseJudge: boolean;
  isSponsorRep: boolean;
  soleSponsorEnterpriseId: number | null;
}> {
  const { rows } = await db.query<{
    is_enterprise_judge: boolean;
    is_sponsor_rep: boolean;
    sole_sponsor_enterprise_id: number | null;
  }>(
    `SELECT
       EXISTS (
         SELECT 1 FROM enterprise_judge_links j
           JOIN enterprises e ON e.id = j.enterprise_id
          WHERE j.user_id = u.id AND e.event_key = current_edition()
       ) AS is_enterprise_judge,
       EXISTS (
         SELECT 1 FROM sponsors s
           JOIN enterprises e ON e.id = s.enterprise_id
          WHERE s.user_id = u.id AND e.event_key = current_edition()
       ) AS is_sponsor_rep,
       (SELECT CASE WHEN count(DISTINCT s.enterprise_id) = 1 THEN min(s.enterprise_id) END
          FROM sponsors s
          JOIN enterprises e ON e.id = s.enterprise_id
         WHERE s.user_id = u.id AND e.event_key = current_edition()
       ) AS sole_sponsor_enterprise_id
       FROM users u
      WHERE u.id = $1
        AND u.account_state = 'active'
        AND u.anonymized_at IS NULL`,
    [userId],
  );
  const row = rows[0];
  return {
    isEnterpriseJudge: row?.is_enterprise_judge === true,
    isSponsorRep: row?.is_sponsor_rep === true,
    soleSponsorEnterpriseId: row?.sole_sponsor_enterprise_id ?? null,
  };
}

/**
 * `is_visible` and capabilities do not affect event access; ticket and app-entry callers must
 * share this rule.
 */
export async function hasEventAccess(db: Queryable, userId: number): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1
       FROM user_event_access
      WHERE user_id = $1
      LIMIT 1`,
    [userId],
  );
  return rows.length > 0;
}

/** H8, H10: the caller must run this in a transaction holding the user row lock. */
export async function assignAttendeeRole(
  client: Queryable,
  userId: number,
  category: "mentor" | "participant",
  actorId: number,
): Promise<void> {
  const targetRoleName = ATTENDEE_ROLE_NAMES[category];
  const { rows: targetRows } = await client.query(
    `SELECT id FROM roles
      WHERE name = $1 AND is_seeded = true AND deleted_at IS NULL
      ORDER BY position DESC LIMIT 1`,
    [targetRoleName],
  );
  const targetRoleId = targetRows[0]?.id as number | undefined;
  if (!targetRoleId) {
    throw new ConflictError(
      `The seeded ${targetRoleName} role is missing or deleted — restore it before classifying attendees`,
      { category },
    );
  }
  // H53
  const { rows: removed } = await client.query(
    `DELETE FROM user_roles ur
      USING roles r
     WHERE ur.role_id = r.id AND ur.user_id = $1
       AND (ur.event_key IS NULL OR ur.event_key = current_edition())
       AND r.name = ANY($3::text[]) AND r.id <> $2
     RETURNING ur.role_id, ur.source`,
    [userId, targetRoleId, [ATTENDEE_ROLE_NAMES.mentor, ATTENDEE_ROLE_NAMES.participant]],
  );
  await auditMany(
    client,
    (removed as { role_id: number; source: string | null }[]).map((row) => ({
      actorId,
      entityType: "role",
      entityId: row.role_id,
      action: "remove_user",
      source: "system",
      before: { userId, source: row.source },
    })),
  );
  await client.query(
    `INSERT INTO user_roles (user_id, role_id, assigned_by, source)
     VALUES ($1, $2, $3, 'attendee_role_assigned')
     ON CONFLICT (user_id, role_id, event_key) DO NOTHING`,
    [userId, targetRoleId, actorId],
  );
}
