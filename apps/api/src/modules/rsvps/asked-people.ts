import type { Language } from "@hackos/shared/locale";
import type { AttendanceKind } from "@hackos/shared/onboarding";
import { pool } from "../../db/pool.js";
import { currentEventKey } from "../../lib/event-context.js";
import { fixtureReadFilter } from "../../lib/fixture-subject-scope.js";
import { type OptionalPage, pageSlice } from "../../lib/pagination.js";
import { offeredRsvpsByUser } from "./service.js";

export interface PersonGroup {
  id: number;
  name: string;
}

/** H55: only publicly visible roles can be asked an RSVP. */
export const PERSON_GROUPS_SQL = `
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id', ro.id, 'name', ro.name) ORDER BY ro.position DESC)
              FROM roles ro
             WHERE ro.is_visible AND ro.deleted_at IS NULL
               AND EXISTS (SELECT 1 FROM user_roles ur
                            WHERE ur.role_id = ro.id AND ur.user_id = u.id
                              AND (ur.event_key IS NULL OR ur.event_key = current_edition()))), '[]') AS roles,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name) ORDER BY e.name, e.id)
              FROM enterprises e
             WHERE e.event_key = current_edition()
               AND EXISTS (SELECT 1 FROM sponsors sp
                            WHERE sp.enterprise_id = e.id AND sp.user_id = u.id)), '[]') AS enterprises`;

export interface OfferedPerson {
  userId: number;
  name: string | null;
  surname: string | null;
  kind: AttendanceKind | null;
}

export async function withAnswers<T extends OfferedPerson>(
  viewerId: number,
  people: T[],
  eventKey: string,
) {
  const { rows } = await pool.query<{ language: Language }>(
    `SELECT language FROM users WHERE id = $1`,
    [viewerId],
  );
  const distinct = [...new Map(people.map((person) => [person.userId, person])).values()];
  const offered = await offeredRsvpsByUser(pool, distinct, eventKey, rows[0]?.language ?? "en");
  return people.map((person) => ({
    ...person,
    items: (offered.get(person.userId) ?? []).map(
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

/** H43, H55 */
export async function askedPeople(actorId: number, page: OptionalPage) {
  const eventKey = await currentEventKey(pool);
  const fixtureFilter = await fixtureReadFilter(pool, actorId, "u");
  const { rows } = await pool.query<
    OfferedPerson & { kind: AttendanceKind; roles: PersonGroup[]; enterprises: PersonGroup[] }
  >(
    `SELECT u.id AS "userId", u.name, u.surname, k.kind, ${PERSON_GROUPS_SQL}
       FROM users u
       JOIN event_attendance_kinds k ON k.user_id = u.id AND k.event_key = $1 AND k.kind IS NOT NULL
      WHERE u.account_state = 'active' AND u.anonymized_at IS NULL${fixtureFilter}
      ORDER BY u.surname NULLS LAST, u.name NULLS LAST, u.id`,
    [eventKey],
  );
  const asked = (await withAnswers(actorId, rows, eventKey)).filter(
    (person) => person.items.length > 0,
  );
  return {
    people: pageSlice(asked, page),
    ...(page.limit === undefined ? {} : { total: asked.length }),
  };
}
