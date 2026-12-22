import { scheduleEventReminders } from "./event-reminders.js";
import { scheduleLifecycleReminders } from "./lifecycle-reminders.js";
import { scheduleRsvpReminders } from "./rsvp-reminders.js";
import { scheduleActivityReminders } from "./schedule-reminders.js";

export async function registerRemindersModule(): Promise<void> {
  await scheduleEventReminders();
  await scheduleActivityReminders();
  await scheduleLifecycleReminders();
  await scheduleRsvpReminders();
}
