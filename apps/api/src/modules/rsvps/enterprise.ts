import type { Language } from "@hackos/shared/locale";
import { pool } from "../../db/pool.js";
import { ForbiddenError } from "../../lib/errors.js";
import { currentEventKey } from "../event/context.js";
import { listEnterprises } from "../sponsors/service.js";
import { offeredRsvpsByUser } from "./service.js";

/**
 * Company members' RSVPs, read-only (H43, H55): a member sees their own
 * company through the link alone, so sponsors:manage alone does not open it;
 * logistics:stats, which already reads who answered what, sees every company.
 * No dietary or health data is part of either view.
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

async function membersByEnterprise(viewerId: number, enterpriseIds: number[]) {
  const eventKey = await currentEventKey(pool);
  const [viewer, { rows }] = await Promise.all([
    pool.query<{ language: Language }>(`SELECT language FROM users WHERE id = $1`, [viewerId]),
    pool.query<{
      enterprise_id: number;
      id: number;
      name: string | null;
      surname: string | null;
      kind: string | null;
    }>(
      `SELECT s.enterprise_id, u.id, u.name, u.surname, k.kind
         FROM sponsors s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN event_attendance_kinds k ON k.user_id = u.id AND k.event_key = $2
        WHERE s.enterprise_id = ANY($1::int[])
          AND u.account_state = 'active' AND u.anonymized_at IS NULL
        ORDER BY u.surname NULLS LAST, u.name NULLS LAST, u.id`,
      [enterpriseIds, eventKey],
    ),
  ]);
  const kinds = new Map(rows.map((row) => [row.id, row.kind]));
  const offered = await offeredRsvpsByUser(
    pool,
    [...kinds].map(([userId, kind]) => ({ userId, kind })),
    eventKey,
    viewer.rows[0]?.language ?? "en",
  );
  return (enterpriseId: number) =>
    rows
      .filter((row) => row.enterprise_id === enterpriseId)
      .map((row) => ({
        userId: row.id,
        name: row.name,
        surname: row.surname,
        items: (offered.get(row.id) ?? []).map(
          ({ activityId, name, date, startsAt, isMeal, answer }) => ({
            activityId,
            name,
            date,
            startsAt,
            isMeal,
            answer,
          }),
        ),
      }));
}

export async function enterpriseRsvps(actorId: number, enterpriseId: number) {
  await assertBelongs(actorId, enterpriseId);
  const members = await membersByEnterprise(actorId, [enterpriseId]);
  return { members: members(enterpriseId) };
}

export async function allEnterpriseRsvps(actorId: number) {
  const enterprises = await listEnterprises(actorId);
  const members = await membersByEnterprise(
    actorId,
    enterprises.map((enterprise) => Number(enterprise.id)),
  );
  return {
    enterprises: enterprises.map((enterprise) => ({
      id: Number(enterprise.id),
      name: String(enterprise.name),
      members: members(Number(enterprise.id)),
    })),
  };
}
