import type { Queryable } from "../../db/pool.js";

const SPEAKERS = `ARRAY(SELECT ss.user_id FROM schedule_speakers ss
                         WHERE ss.schedule_id = s.id ORDER BY ss.position, ss.user_id)`;

/** H69 */
export async function copySlotToActivity(client: Queryable, scheduleId: number) {
  await client.query(
    `UPDATE sponsor_activities a
        SET title = s.title, description = s.description, type = s.type,
            primary_language = s.primary_language, title_i18n = s.title_i18n,
            description_i18n = s.description_i18n, guest_speakers = s.guest_speakers,
            speaker_user_ids = ${SPEAKERS}
       FROM schedule s
      WHERE s.id = $1 AND a.schedule_id = s.id
        AND (a.title, a.description, a.type, a.primary_language, a.title_i18n,
             a.description_i18n, a.guest_speakers, a.speaker_user_ids)
            IS DISTINCT FROM
            (s.title, s.description, s.type, s.primary_language, s.title_i18n,
             s.description_i18n, s.guest_speakers, ${SPEAKERS})`,
    [scheduleId],
  );
}

/** The activity keeps its content. Returns its id, for the caller's audit entry (H53). */
export async function unplaceActivity(
  client: Queryable,
  scheduleId: number,
): Promise<number | null> {
  const { rows } = await client.query<{ id: number }>(
    `UPDATE sponsor_activities SET schedule_id = NULL WHERE schedule_id = $1 RETURNING id`,
    [scheduleId],
  );
  return rows[0]?.id ?? null;
}
