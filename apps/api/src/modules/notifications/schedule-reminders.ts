import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Language } from "@hackos/shared/locale";
import { config } from "../../config.js";
import { type Queryable, withTransaction } from "../../db/pool.js";
import { isScopedEditionClosed } from "../../lib/edition.js";
import { translateEmail } from "../../lib/i18n.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { attendeeScheduleAudiencesForUsers, type ScheduleAudience } from "../logistics/schedule.js";
import { readNotificationAutomationSettings } from "./automation-settings.js";
import {
  DEFAULT_CHANNELS,
  liveTokenSql,
  type NotifyOptions,
  notifyMany,
  REMINDER_CHANNEL_CATEGORY,
  resolveChannelsMany,
} from "./service.js";
import { normalizeLanguage } from "./templates.js";

// H51: opting in (`schedule:<id>` or `schedule:type:<kind>`) is a plain membership marker (any
// enabled=true row), unlike notify()'s default-enabled fallback. Channels come from the shared
// `schedule` category: one config for every reminder, not one per activity.

const QUEUE_NAME = "schedule-reminders";

/** A device report older than this is ignored, so a stale device falls back to the server push. */
const LOCAL_REMINDER_FRESH_HOURS = 48;

async function usersCoveredByLocalReminders(
  client: Queryable,
  userIds: number[],
  itemId: number,
  startsAtMs: number,
  leadMinutes: number,
): Promise<Set<number>> {
  if (userIds.length === 0) return new Set();
  const { rows } = await client.query<{ user_id: number }>(
    `SELECT pt.user_id FROM push_tokens pt
      WHERE pt.user_id = ANY($1::int[]) AND ${liveTokenSql("pt")}
      GROUP BY pt.user_id
     HAVING bool_and(
              local_reminders_synced_at > now() - make_interval(hours => $2)
              AND local_reminders_lead_minutes = $3
              AND local_reminders @> $4::jsonb)`,
    [
      userIds,
      LOCAL_REMINDER_FRESH_HOURS,
      leadMinutes,
      JSON.stringify([{ id: itemId, startsAtMs }]),
    ],
  );
  return new Set(rows.map((row) => row.user_id));
}

interface DueScheduleRow {
  id: number;
  title: string;
  title_i18n: Record<string, string | null> | null;
  audiences: string[];
  location: string | null;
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

async function visibleAudienceLanguages(
  client: Queryable,
  userIds: number[],
  itemAudiences: string[],
): Promise<Map<number, Language>> {
  if (userIds.length === 0) return new Map();
  const { rows } = await client.query<{ id: number; language: string | null; staff: boolean }>(
    `SELECT u.id, u.language,
            EXISTS (SELECT 1 FROM user_effective_capabilities uec
                     WHERE uec.user_id = u.id AND uec.capability = ANY($2::text[])) AS staff
       FROM users u WHERE u.id = ANY($1::int[])`,
    [userIds, [CAPABILITIES.SCHEDULE_READ, CAPABILITIES.SCHEDULE_MANAGE, CAPABILITIES.ADMIN_ALL]],
  );
  const audiences = await attendeeScheduleAudiencesForUsers(userIds, client);
  return new Map(
    rows
      .filter(
        (u) =>
          u.staff || itemAudiences.some((a) => audiences.get(u.id)?.has(a as ScheduleAudience)),
      )
      .map((u) => [u.id, normalizeLanguage(u.language)]),
  );
}

export async function runScheduleRemindersOnce(): Promise<{ reminded: number; notified: number }> {
  return withTransaction(async (client) => {
    // Event setting (H45, H51): the organizer switch and the lead time.
    const automation = await readNotificationAutomationSettings(client);
    if (!automation.scheduleRemindersEnabled) return { reminded: 0, notified: 0 };
    // Workers ignore a closed edition (multi-edition plan).
    if (await isScopedEditionClosed(client)) return { reminded: 0, notified: 0 };
    const { rows } = await client.query(
      `SELECT id, title, title_i18n, audiences, location, starts_at, type FROM schedule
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

      // No JS-side window re-check: the claim query above already gated on the
      // DB clock (see announcements-publisher.ts for the same reasoning).
      for (const row of rows as DueScheduleRow[]) {
        const category = `schedule:${row.id}`;
        const kindCategory = row.type ? `schedule:type:${row.type}` : null;
        // An item-level row, when present, always wins over the kind-level
        // one instead of the two being OR'd — otherwise muting a single
        // entry inside an otherwise-subscribed kind (H59 mobile bell UX)
        // couldn't actually suppress that entry's reminder.
        const { rows: audienceRows } = await client.query(
          `WITH item_pref AS (
             SELECT user_id, bool_or(enabled) AS item_enabled
             FROM notification_preferences
             WHERE category = $1
             GROUP BY user_id
           )
           SELECT np.user_id
             FROM item_pref np
             JOIN users u ON u.id = np.user_id
            WHERE np.item_enabled = true
              AND u.account_state = 'active' AND u.anonymized_at IS NULL
           UNION
           SELECT p.user_id
             FROM notification_preferences p
             JOIN users u ON u.id = p.user_id
            WHERE $2::text IS NOT NULL AND p.category = $2 AND p.enabled = true
              AND p.user_id NOT IN (SELECT user_id FROM item_pref)
              AND u.account_state = 'active' AND u.anonymized_at IS NULL`,
          [category, kindCategory],
        );

        const covered = await usersCoveredByLocalReminders(
          client,
          (audienceRows as { user_id: number }[]).map((audience) => audience.user_id),
          row.id,
          row.starts_at.getTime(),
          automation.scheduleReminderLeadMinutes,
        );
        const locationSuffix = row.location ? ` · ${row.location}` : "";
        const languages = await visibleAudienceLanguages(
          client,
          (audienceRows as { user_id: number }[]).map((a) => a.user_id),
          row.audiences,
        );
        const audienceIds = [...languages.keys()];
        const resolvedByUser = await resolveChannelsMany(
          client,
          audienceIds.map((userId) => ({
            userId,
            category: REMINDER_CHANNEL_CATEGORY,
            candidates: DEFAULT_CHANNELS,
          })),
        );
        const reminders: NotifyOptions[] = [];
        audienceIds.forEach((userId, idx) => {
          const resolved = resolvedByUser[idx] ?? [];
          // The phone fires this reminder itself, also offline (H51).
          const channels = covered.has(userId)
            ? resolved.filter((channel) => channel !== "push")
            : resolved;
          if (channels.length === 0) return;
          const language = languages.get(userId) as Language;
          reminders.push({
            userId,
            category,
            channels,
            payload: {
              template: "schedule.reminder",
              vars: {
                title: row.title_i18n?.[language] || row.title_i18n?.en || row.title,
                locationLine: row.location
                  ? `\n\n${translateEmail("mail.schedule.reminder.location", language, { location: row.location })}`
                  : "",
                locationSuffix,
                startsAtLabel: formatStartsAt(row.starts_at, timezone, language),
              },
            },
          });
        });
        await notifyMany(client, reminders);
        notified += reminders.length;

        await client.query(`UPDATE schedule SET reminded_at = now() WHERE id = $1`, [row.id]);
      }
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
