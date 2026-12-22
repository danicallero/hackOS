/**
 * H45, H50-H52. Event-level switch and timing; users' own opt-ins
 * (`notification_preferences`) stay separate.
 */

export const SCHEDULE_REMINDER_LEAD_MINUTES_DEFAULT = 15;
export const SCHEDULE_REMINDER_LEAD_MINUTES_MIN = 1;
export const SCHEDULE_REMINDER_LEAD_MINUTES_MAX = 1440;

export interface NotificationAutomationSettings {
  scheduleRemindersEnabled: boolean;
  /** The override when `scheduleReminderLeadCustom`, else the default. */
  scheduleReminderLeadMinutes: number;
  defaultScheduleReminderLeadMinutes: number;
  scheduleReminderLeadCustom: boolean;
}
