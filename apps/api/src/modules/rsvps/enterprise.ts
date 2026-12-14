import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { assertFixtureSubjectScope } from "../../lib/fixture-subject-scope.js";
import { currentEventKey } from "../event/context.js";
import { attendanceKind } from "../identity/attendance.js";
import { offeredRsvps, type RsvpAnswer, submitRsvps, toRsvpItem } from "./service.js";

/**
 * A company representative's view of their own company's RSVPs (H43, H55).
 * Being linked to the company is the only grant: sponsors:manage alone does not
 * open it, so dietary data never reaches staff who lack the catering
 * capabilities through this route.
 */

async function assertRepresents(db: Queryable, actorId: number, enterpriseId: number) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM sponsors WHERE user_id = $1 AND enterprise_id = $2 FOR SHARE`,
    [actorId, enterpriseId],
  );
  if (!rowCount)
    throw new ForbiddenError("Only this company's representatives can see its members' RSVPs", {
      code: "not_enterprise_member",
      enterpriseId,
    });
}

async function assertMember(db: Queryable, userId: number, enterpriseId: number) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM sponsors WHERE user_id = $1 AND enterprise_id = $2 FOR SHARE`,
    [userId, enterpriseId],
  );
  if (!rowCount) throw new NotFoundError("Company member not found", { userId, enterpriseId });
}

interface MemberRow {
  id: number;
  name: string | null;
  surname: string | null;
  intolerances: Array<{ id: number; label: Record<string, string> }> | null;
  notes: string | null;
}

async function memberItems(userId: number, eventKey: string, language: "es" | "gl" | "en") {
  const kind = await attendanceKind(pool, userId);
  const offered = await offeredRsvps(pool, userId, kind, eventKey, language);
  return offered.map((entry) => ({ ...toRsvpItem(entry), startsAt: entry.startsAt }));
}

async function viewerLanguage(actorId: number) {
  const { rows } = await pool.query<{ language: "es" | "gl" | "en" }>(
    `SELECT language FROM users WHERE id = $1`,
    [actorId],
  );
  return rows[0]?.language ?? "en";
}

export async function enterpriseRsvps(actorId: number, enterpriseId: number) {
  await assertRepresents(pool, actorId, enterpriseId);
  const [eventKey, language] = await Promise.all([currentEventKey(pool), viewerLanguage(actorId)]);
  const { rows } = await pool.query<MemberRow>(
    `SELECT u.id, u.name, u.surname,
            (SELECT jsonb_agg(jsonb_build_object('id', fi.id, 'label', fi.label) ORDER BY fi.id)
               FROM food_intolerances fi WHERE fi.id = ANY(u.food_intolerances)) AS intolerances,
            nullif(btrim(u.food_intolerance_notes), '') AS notes
       FROM sponsors s JOIN users u ON u.id = s.user_id
      WHERE s.enterprise_id = $1 AND u.account_state = 'active' AND u.anonymized_at IS NULL
      ORDER BY u.surname NULLS LAST, u.name NULLS LAST, u.id`,
    [enterpriseId],
  );
  const members = await Promise.all(
    rows.map(async (row) => {
      const items = await memberItems(row.id, eventKey, language);
      // Data minimization: restrictions matter only to someone who is offered food.
      const eatsHere = items.some((item) => item.isMeal);
      return {
        userId: row.id,
        name: row.name,
        surname: row.surname,
        dietary: eatsHere ? { intolerances: row.intolerances ?? [], notes: row.notes } : null,
        items,
      };
    }),
  );
  const disclosed = members
    .filter((m) => m.dietary && (m.dietary.intolerances.length > 0 || m.dietary.notes))
    .map((m) => m.userId);
  if (disclosed.length > 0) {
    await withTransaction((client) =>
      audit(client, {
        actorId,
        entityType: "enterprise",
        entityId: enterpriseId,
        action: "sponsor_rsvps.dietary_read",
        source: "web",
        after: { userIds: disclosed },
      }),
    );
  }
  return { members };
}

export async function answerForMember(
  actorId: number,
  enterpriseId: number,
  userId: number,
  activityId: number,
  answer: RsvpAnswer,
) {
  await assertRepresents(pool, actorId, enterpriseId);
  await assertMember(pool, userId, enterpriseId);
  await assertFixtureSubjectScope(pool, actorId, userId);
  await submitRsvps(userId, [{ activityId, answer }], {
    actorId,
    representative: {
      enterpriseId,
      assertLinked: async (client) => {
        await assertRepresents(client, actorId, enterpriseId);
        await assertMember(client, userId, enterpriseId);
      },
    },
  });
  const [eventKey, language] = await Promise.all([currentEventKey(pool), viewerLanguage(actorId)]);
  return { items: await memberItems(userId, eventKey, language) };
}
