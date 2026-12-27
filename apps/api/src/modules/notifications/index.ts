import type { FastifyInstance } from "fastify";
import { scheduleAnnouncementsPublisher } from "./announcements-publisher.js";
import { scheduleAuditOriginPurger } from "./audit-retention.js";
import { scheduleOutboxDispatcher } from "./dispatcher.js";
import { scheduleExpiredSessionsPurger } from "./expired-sessions.js";
import { registerAnnouncementRoutes } from "./routes/announcements.js";
import { registerAuditRoutes } from "./routes/audit.js";
import { registerAutomationRoutes } from "./routes/automation.js";
import { registerInboxRoutes } from "./routes/inbox.js";
import { registerLocalReminderRoutes } from "./routes/local-reminders.js";
import { registerPreferenceRoutes } from "./routes/preferences.js";
import { registerPushTokenRoutes } from "./routes/push-tokens.js";
import { registerTestEmailRoutes } from "./routes/test-email.js";
import { registerUnsubscribeRoutes } from "./routes/unsubscribe.js";

/** Notifications, announcements, audit (H50-H53). */
export async function registerNotificationsModule(app: FastifyInstance): Promise<void> {
  registerPreferenceRoutes(app);
  await registerUnsubscribeRoutes(app);
  registerPushTokenRoutes(app);
  registerLocalReminderRoutes(app);
  registerInboxRoutes(app);
  registerAnnouncementRoutes(app);
  registerAuditRoutes(app);
  registerAutomationRoutes(app);
  registerTestEmailRoutes(app);

  await scheduleOutboxDispatcher();
  await scheduleAnnouncementsPublisher();
  await scheduleExpiredSessionsPurger();
  await scheduleAuditOriginPurger();
}
