import type { Queryable } from "../../db/pool.js";

/** H74: the activity as it stands after a change. */
export async function recordActivityVersion(
  client: Queryable,
  editorId: number | null,
  activityId: number,
  action: "create" | "edit" | "place" | "release",
) {
  await client.query(
    `INSERT INTO sponsor_activity_versions (activity_id, editor_id, action, snapshot)
     SELECT a.id, $2, $3, to_jsonb(a) FROM sponsor_activities a WHERE a.id = $1`,
    [activityId, editorId, action],
  );
}

const SPEAKERS = `ARRAY(SELECT ss.user_id FROM schedule_speakers ss
                         WHERE ss.schedule_id = s.id ORDER BY ss.position, ss.user_id)`;

/** H69: the placed activity says what its schedule item says. */
export async function copySlotToActivity(
  client: Queryable,
  editorId: number | null,
  scheduleId: number,
) {
  const { rows } = await client.query<{ id: number }>(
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
             s.description_i18n, s.guest_speakers, ${SPEAKERS})
      RETURNING a.id`,
    [scheduleId],
  );
  if (rows[0]) await recordActivityVersion(client, editorId, rows[0].id, "edit");
}

/** Takes whatever activity is in a slot out of it; the activity keeps its content. */
export async function unplaceActivity(
  client: Queryable,
  editorId: number | null,
  scheduleId: number,
) {
  const { rows } = await client.query<{ id: number }>(
    `UPDATE sponsor_activities SET schedule_id = NULL WHERE schedule_id = $1 RETURNING id`,
    [scheduleId],
  );
  if (rows[0]) await recordActivityVersion(client, editorId, rows[0].id, "release");
}
