import type { FastifyInstance } from "fastify";
import { scheduleAnnouncementsPublisher } from "./announcements-publisher.js";
import { scheduleOutboxDispatcher } from "./dispatcher.js";
import { scheduleExpiredSessionsPurger } from "./expired-sessions.js";
import { scheduleLifecycleReminders } from "./lifecycle-reminders.js";
import { registerAnnouncementRoutes } from "./routes/announcements.js";
import { registerAuditRoutes } from "./routes/audit.js";
import { registerAutomationRoutes } from "./routes/automation.js";
import { registerInboxRoutes } from "./routes/inbox.js";
import { registerLocalReminderRoutes } from "./routes/local-reminders.js";
import { registerPreferenceRoutes } from "./routes/preferences.js";
import { registerPushTokenRoutes } from "./routes/push-tokens.js";
import { registerTestEmailRoutes } from "./routes/test-email.js";
import { scheduleRsvpReminders } from "./rsvp-reminders.js";
import { scheduleActivityReminders } from "./schedule-reminders.js";

/**
 * WS-F: notifications, announcements, audit surface (H50-H53). See
 * dispatcher.ts, announcements-publisher.ts and schedule-reminders.ts (H51,
 * issue #80) for the background jobs; service.ts's `notify()` is the
 * contract other modules import to enqueue notifications (raw INSERT into
 * notification_outbox also works, siblings already do that in a few places).
 */
export async function registerNotificationsModule(app: FastifyInstance): Promise<void> {
  registerPreferenceRoutes(app);
  registerPushTokenRoutes(app);
  registerLocalReminderRoutes(app);
  registerInboxRoutes(app);
  registerAnnouncementRoutes(app);
  registerAuditRoutes(app);
  registerAutomationRoutes(app);
  registerTestEmailRoutes(app);

  await scheduleOutboxDispatcher();
  await scheduleAnnouncementsPublisher();
  await scheduleActivityReminders();
  await scheduleLifecycleReminders();
  await scheduleRsvpReminders();
  await scheduleExpiredSessionsPurger();
}
