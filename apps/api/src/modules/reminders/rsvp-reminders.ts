import type { Language } from "@hackos/shared/locale";
import { config } from "../../config.js";
import { withTransaction } from "../../db/pool.js";
import { isScopedEditionClosed } from "../../lib/edition.js";
import { currentEventKey } from "../../lib/event-context.js";
import { getEventTimezone } from "../../lib/event-info.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { webUrl } from "../account-removal/unverified-removal.js";
import { notifyMany, REMINDER_CHANNEL_CATEGORY } from "../notifications/service.js";
import { normalizeLanguage } from "../notifications/templates.js";
import { CUTOFF_HOURS_SQL, offeredRsvpsByUser } from "../rsvps/service.js";

const QUEUE_NAME = "rsvp-reminders";
const LEAD_HOURS = 24;
const LOCALES: Record<Language, string> = { es: "es-ES", gl: "gl-ES", en: "en-GB" };

export async function runRsvpRemindersOnce(): Promise<number> {
  return withTransaction(async (client) => {
    if (await isScopedEditionClosed(client)) return 0;
    const eventKey = await currentEventKey(client);
    // Lock the same user row as RSVP submission, so the digest and answers cannot race.
    const { rows: people } = await client.query<{ id: number; kind: string; language: string }>(
      `SELECT u.id, k.kind, u.language FROM users u
       JOIN event_attendance_kinds k ON k.user_id = u.id AND k.event_key = $1
       WHERE k.kind IS NOT NULL AND k.kind <> 'participant'
         AND u.account_state = 'active' AND NOT u.is_test_account
         AND EXISTS (
           SELECT 1 FROM activity_rsvp_settings st
           JOIN activities a ON a.id = st.activity_id
           JOIN schedule s ON s.id = a.schedule_id
           WHERE st.event_key = $1 AND st.enabled AND s.visibility = 'shown'
             AND COALESCE(st.closes_at, s.starts_at - make_interval(hours => ${CUTOFF_HOURS_SQL})) > now()
             AND COALESCE(st.closes_at, s.starts_at - make_interval(hours => ${CUTOFF_HOURS_SQL})) <= now() + make_interval(hours => $2)
             AND NOT EXISTS (SELECT 1 FROM activity_rsvps r WHERE r.user_id = u.id AND r.activity_id = a.id AND r.event_key = $1)
             AND NOT EXISTS (SELECT 1 FROM activity_rsvp_reminders r WHERE r.user_id = u.id AND r.activity_id = a.id AND r.event_key = $1)
         )
       ORDER BY u.id FOR UPDATE OF u SKIP LOCKED`,
      [eventKey, LEAD_HOURS],
    );
    if (!people.length) return 0;
    const timezone = await getEventTimezone(client);
    const { rows: prior } = await client.query<{ user_id: number; activity_id: number }>(
      `SELECT user_id, activity_id FROM activity_rsvp_reminders
       WHERE event_key = $1 AND user_id = ANY($2::int[])`,
      [eventKey, people.map((p) => p.id)],
    );
    const reminded = new Set(prior.map((r) => `${r.user_id}:${r.activity_id}`));
    const now = Date.now();
    const notifications = [];
    for (const language of ["es", "gl", "en"] as const) {
      const group = people.filter((p) => normalizeLanguage(p.language) === language);
      const offered = await offeredRsvpsByUser(
        client,
        group.map((p) => ({ userId: p.id, kind: p.kind })),
        eventKey,
        language,
      );
      const formatter = (options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(LOCALES[language], {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
          timeZone: timezone,
          ...options,
        });
      const start = formatter({ weekday: "short" });
      const closing = formatter({ timeZoneName: "short" });
      const deadline = formatter({ month: "long" });
      const list = new Intl.ListFormat(LOCALES[language], { type: "conjunction" });
      for (const person of group) {
        const due = (offered.get(person.id) ?? []).filter(
          (item) =>
            !item.answered &&
            !item.locked &&
            !reminded.has(`${person.id}:${item.activityId}`) &&
            new Date(item.closesAt).getTime() <= now + LEAD_HOURS * 3600_000,
        );
        if (!due.length) continue;
        await client.query(
          `INSERT INTO activity_rsvp_reminders (user_id, activity_id, event_key)
           SELECT $1, unnest($2::int[]), $3`,
          [person.id, due.map((item) => item.activityId), eventKey],
        );
        notifications.push({
          userId: person.id,
          category: REMINDER_CHANNEL_CATEGORY,
          payload: {
            template: "rsvp.reminder",
            vars: {
              names: list.format(due.map((item) => item.name)),
              deadline: deadline.format(
                Math.min(...due.map((item) => new Date(item.closesAt).getTime())),
              ),
              items: due
                .map(
                  (item) =>
                    `• ${item.name}: ${start.format(new Date(item.date))} (${closing.format(new Date(item.closesAt))})`,
                )
                .join("\n"),
              url: webUrl("/settings/profile?tab=attendance"),
            },
          },
        });
      }
    }
    await notifyMany(client, notifications);
    return notifications.length;
  });
}

registerWorker(QUEUE_NAME, async () => {
  await runRsvpRemindersOnce();
});

export async function scheduleRsvpReminders(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE_NAME).add(
    QUEUE_NAME,
    {},
    {
      repeat: { every: 10 * 60_000 },
      jobId: QUEUE_NAME,
      removeOnComplete: true,
      removeOnFail: true,
    },
  );
}
