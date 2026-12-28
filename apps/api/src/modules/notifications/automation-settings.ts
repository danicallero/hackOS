import {
  type NotificationAutomationSettings,
  SCHEDULE_REMINDER_LEAD_MINUTES_DEFAULT,
} from "@hackos/shared/notification-automation";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { getQueue } from "../../lib/queues.js";

/**
 * H45, H51, H52. Only an intentional override is stored (R018): NULL means the built-in default, and
 * a missing row reads as enabled, so a cleaned table never silences reminders.
 */

const SCHEDULE_REMINDERS_QUEUE = "schedule-reminders";

export async function readNotificationAutomationSettings(
  db: Queryable = pool,
): Promise<NotificationAutomationSettings> {
  const { rows } = await db.query<{
    schedule_reminders_enabled: boolean;
    schedule_reminder_lead_minutes: number | null;
  }>(
    `SELECT schedule_reminders_enabled, schedule_reminder_lead_minutes
       FROM notification_automation_settings WHERE event_key = current_edition()`,
  );
  const lead = rows[0]?.schedule_reminder_lead_minutes ?? null;
  return {
    scheduleRemindersEnabled: rows[0]?.schedule_reminders_enabled ?? true,
    scheduleReminderLeadMinutes: lead ?? SCHEDULE_REMINDER_LEAD_MINUTES_DEFAULT,
    defaultScheduleReminderLeadMinutes: SCHEDULE_REMINDER_LEAD_MINUTES_DEFAULT,
    scheduleReminderLeadCustom: lead !== null,
  };
}

export interface NotificationAutomationInput {
  scheduleRemindersEnabled?: boolean;
  /** `undefined` keeps it; `null` or the default itself clears the override. */
  scheduleReminderLeadMinutes?: number | null;
}

/** H53 */
export async function saveNotificationAutomationSettings(
  actorId: number,
  input: NotificationAutomationInput,
): Promise<NotificationAutomationSettings> {
  return withTransaction(async (client) => {
    await client.query(
      `INSERT INTO notification_automation_settings (event_key) VALUES (current_edition()) ON CONFLICT (event_key) DO NOTHING`,
    );
    await client.query(
      `SELECT event_key FROM notification_automation_settings WHERE event_key = current_edition() FOR UPDATE`,
    );
    const before = await readNotificationAutomationSettings(client);
    if (input.scheduleRemindersEnabled !== undefined) {
      await client.query(
        `UPDATE notification_automation_settings SET schedule_reminders_enabled = $1 WHERE event_key = current_edition()`,
        [input.scheduleRemindersEnabled],
      );
    }
    if (input.scheduleReminderLeadMinutes !== undefined) {
      const override =
        input.scheduleReminderLeadMinutes === SCHEDULE_REMINDER_LEAD_MINUTES_DEFAULT
          ? null
          : input.scheduleReminderLeadMinutes;
      await client.query(
        `UPDATE notification_automation_settings SET schedule_reminder_lead_minutes = $1 WHERE event_key = current_edition()`,
        [override],
      );
    }
    const after = await readNotificationAutomationSettings(client);
    await audit(client, {
      actorId,
      entityType: "notification_automation_settings",
      entityId: 1,
      action: "update",
      before,
      after,
    });
    return after;
  });
}

const KICK_DEBOUNCE_MS = 2_000;

/**
 * Applies a new lead or switch without waiting for the next tick. The settings are already committed,
 * so a failed kick is logged and left to the repeatable tick.
 */
export async function requestScheduleRemindersRun(): Promise<void> {
  try {
    await getQueue(SCHEDULE_REMINDERS_QUEUE).add(
      "kick",
      {},
      {
        delay: KICK_DEBOUNCE_MS,
        deduplication: { id: `${SCHEDULE_REMINDERS_QUEUE}-kick`, ttl: KICK_DEBOUNCE_MS },
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  } catch (err) {
    console.warn("[notifications] schedule reminder run could not be queued", err);
  }
}
