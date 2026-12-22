import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Language } from "@hackos/shared/locale";
import { resolveMirroredText } from "@hackos/shared/localized-text";
import type { I18nText } from "@hackos/shared/questions";
import { config } from "../../config.js";
import { type Queryable, withTransaction } from "../../db/pool.js";
import { isScopedEditionClosed } from "../../lib/edition.js";
import { translateEmail } from "../../lib/i18n.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { attendeeScheduleAudiencesForUsers, audienceReaches } from "../logistics/schedule.js";
import { readNotificationAutomationSettings } from "../notifications/automation-settings.js";
import {
  DEFAULT_CHANNELS,
  type NotifyOptions,
  notifyMany,
  REMINDER_CHANNEL_CATEGORY,
  resolveChannelsMany,
} from "../notifications/service.js";
import { normalizeLanguage } from "../notifications/templates.js";

// H51: opting in (`schedule:<id>` or `schedule:type:<kind>`) is a plain membership marker (any
// enabled=true row), unlike notify()'s default-enabled fallback. Channels come from the shared
// `schedule` category: one config for every reminder, not one per activity.

const QUEUE_NAME = "schedule-reminders";

/** A stale device report is ignored, so it falls back to the server push. */
const LOCAL_REMINDER_FRESH_HOURS = 48;

interface DueScheduleRow {
  id: number;
  title: string;
  title_i18n: Record<string, string | null> | null;
  audiences: string[];
  location: string | null;
  location_i18n: I18nText | null;
  starts_at: Date;
  type: string | null;
}

const DATE_LOCALES: Record<Language, string> = { en: "en-GB", es: "es-ES", gl: "gl-ES" };

function formatStartsAt(startsAt: Date, timezone: string, language: Language): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[language], {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: timezone,
  }).format(startsAt);
}

interface ReminderAudience {
  schedule_id: number;
  user_id: number;
}

async function dueAudiences(
  client: Queryable,
  items: DueScheduleRow[],
): Promise<ReminderAudience[]> {
  const { rows } = await client.query<ReminderAudience>(
    `WITH due AS (
       SELECT id, item_category, kind_category
         FROM unnest($1::int[], $2::text[], $3::text[]) AS t(id, item_category, kind_category)
     ), item_pref AS (
       SELECT d.id, p.user_id, bool_or(p.enabled) AS item_enabled
         FROM due d JOIN notification_preferences p ON p.category = d.item_category
        GROUP BY d.id, p.user_id
     )
     SELECT p.id AS schedule_id, p.user_id
       FROM item_pref p JOIN users u ON u.id = p.user_id
      WHERE p.item_enabled AND u.account_state = 'active' AND u.anonymized_at IS NULL
     UNION
     SELECT d.id AS schedule_id, p.user_id
       FROM due d JOIN notification_preferences p ON p.category = d.kind_category
       JOIN users u ON u.id = p.user_id
      WHERE p.enabled AND u.account_state = 'active' AND u.anonymized_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM item_pref i WHERE i.id = d.id AND i.user_id = p.user_id)`,
    [
      items.map((item) => item.id),
      items.map((item) => `schedule:${item.id}`),
      items.map((item) => (item.type ? `schedule:type:${item.type}` : null)),
    ],
  );
  return rows;
}

export async function runScheduleRemindersOnce(): Promise<{ reminded: number; notified: number }> {
  return withTransaction(async (client) => {
    // H45, H51
    const automation = await readNotificationAutomationSettings(client);
    if (!automation.scheduleRemindersEnabled) return { reminded: 0, notified: 0 };
    // Workers ignore a closed edition (multi-edition plan).
    if (await isScopedEditionClosed(client)) return { reminded: 0, notified: 0 };
    const { rows } = await client.query(
      `SELECT id, title, title_i18n, audiences, location, location_i18n, starts_at, type FROM schedule
        WHERE visibility = 'shown'
          AND (publish_at IS NULL OR publish_at <= now())
          AND event_key = current_edition()
          AND reminded_at IS NULL
          AND starts_at > now()
          AND starts_at <= now() + make_interval(mins => $1)
        ORDER BY id
        FOR UPDATE SKIP LOCKED`,
      [automation.scheduleReminderLeadMinutes],
    );

    let notified = 0;
    if (rows.length > 0) {
      const { rows: eventRows } = await client.query(
        `SELECT timezone FROM event_config WHERE id = 1`,
      );
      const timezone: string = eventRows[0]?.timezone || "UTC";

      const items = rows as DueScheduleRow[];
      const candidates = await dueAudiences(client, items);
      const userIds = [...new Set(candidates.map((candidate) => candidate.user_id))];
      const itemById = new Map(items.map((item) => [item.id, item]));
      const { rows: people } = await client.query<{
        id: number;
        language: string | null;
        staff: boolean;
      }>(
        `SELECT u.id, u.language,
                EXISTS (SELECT 1 FROM user_effective_capabilities uec
                         WHERE uec.user_id = u.id AND uec.capability = ANY($2::text[])) AS staff
           FROM users u WHERE u.id = ANY($1::int[])`,
        [
          userIds,
          [CAPABILITIES.SCHEDULE_READ, CAPABILITIES.SCHEDULE_MANAGE, CAPABILITIES.ADMIN_ALL],
        ],
      );
      const peopleById = new Map(people.map((person) => [person.id, person]));
      const audiences = await attendeeScheduleAudiencesForUsers(userIds, client);
      const visible = candidates.filter((candidate) => {
        const person = peopleById.get(candidate.user_id);
        const item = itemById.get(candidate.schedule_id);
        return (
          person &&
          item &&
          (person.staff || audienceReaches(item.audiences, audiences.get(person.id)))
        );
      });
      const visibleUserIds = [...new Set(visible.map((candidate) => candidate.user_id))];
      const resolved = await resolveChannelsMany(
        client,
        visibleUserIds.map((userId) => ({
          userId,
          category: REMINDER_CHANNEL_CATEGORY,
          candidates: DEFAULT_CHANNELS,
        })),
      );
      const channelsByUser = new Map(
        visibleUserIds.map((userId, index) => [userId, resolved[index] ?? []]),
      );
      const { rows: covered } = await client.query<{ schedule_id: number; user_id: number }>(
        `SELECT pair.schedule_id, pair.user_id FROM unnest($1::int[], $2::int[], $3::jsonb[])
           AS pair(schedule_id, user_id, reminder)
         JOIN push_tokens t ON t.user_id = pair.user_id
         GROUP BY pair.schedule_id, pair.user_id, pair.reminder
         HAVING bool_and(t.local_reminders_synced_at > now() - make_interval(hours => $4)
                    AND t.local_reminders_lead_minutes = $5 AND t.local_reminders @> pair.reminder)`,
        [
          visible.map((candidate) => candidate.schedule_id),
          visible.map((candidate) => candidate.user_id),
          visible.map((candidate) => {
            const item = itemById.get(candidate.schedule_id) as DueScheduleRow;
            return JSON.stringify([{ id: item.id, startsAtMs: item.starts_at.getTime() }]);
          }),
          LOCAL_REMINDER_FRESH_HOURS,
          automation.scheduleReminderLeadMinutes,
        ],
      );
      const locallyCovered = new Set(covered.map((row) => `${row.schedule_id}:${row.user_id}`));
      const reminders: NotifyOptions[] = [];
      for (const candidate of visible) {
        const row = itemById.get(candidate.schedule_id) as DueScheduleRow;
        const person = peopleById.get(candidate.user_id) as (typeof people)[number];
        const language = normalizeLanguage(person.language);
        const location = resolveMirroredText(row.location, row.location_i18n, language);
        const resolvedChannels = channelsByUser.get(candidate.user_id) ?? [];
        const channels = locallyCovered.has(`${row.id}:${candidate.user_id}`)
          ? resolvedChannels.filter((channel) => channel !== "push")
          : resolvedChannels;
        if (!channels.length) continue;
        reminders.push({
          userId: candidate.user_id,
          category: `schedule:${row.id}`,
          channels,
          payload: {
            template: "schedule.reminder",
            vars: {
              title: row.title_i18n?.[language] || row.title_i18n?.en || row.title,
              locationLine: location
                ? `\n\n${translateEmail("mail.schedule.reminder.location", language, { location })}`
                : "",
              locationSuffix: location ? `, ${location}` : "",
              startsAtLabel: formatStartsAt(row.starts_at, timezone, language),
            },
          },
        });
      }
      await notifyMany(client, reminders);
      notified = reminders.length;
      await client.query(`UPDATE schedule SET reminded_at = now() WHERE id = ANY($1::int[])`, [
        items.map((item) => item.id),
      ]);
    }
    return { reminded: rows.length, notified };
  });
}

registerWorker(QUEUE_NAME, async () => {
  await runScheduleRemindersOnce();
});

export async function scheduleActivityReminders(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE_NAME).add(
    QUEUE_NAME,
    {},
    { repeat: { every: 15_000 }, jobId: QUEUE_NAME, removeOnComplete: true, removeOnFail: true },
  );
}
