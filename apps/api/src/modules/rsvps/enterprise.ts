import { pool } from "../../db/pool.js";
import { ForbiddenError } from "../../lib/errors.js";
import { currentEventKey } from "../event/context.js";
import { listEnterprises } from "../sponsors/service.js";
import { type OfferedPerson, withAnswers } from "./asked-people.js";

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
  const { rows } = await pool.query<OfferedPerson & { enterpriseId: number }>(
    `SELECT s.enterprise_id AS "enterpriseId", u.id AS "userId", u.name, u.surname, k.kind
       FROM sponsors s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN event_attendance_kinds k ON k.user_id = u.id AND k.event_key = $2
      WHERE s.enterprise_id = ANY($1::int[])
        AND u.account_state = 'active' AND u.anonymized_at IS NULL
      ORDER BY u.surname NULLS LAST, u.name NULLS LAST, u.id`,
    [enterpriseIds, eventKey],
  );
  const members = await withAnswers(viewerId, rows, eventKey);
  return (enterpriseId: number) =>
    members
      .filter((member) => member.enterpriseId === enterpriseId)
      .map(({ userId, name, surname, items }) => ({ userId, name, surname, items }));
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
