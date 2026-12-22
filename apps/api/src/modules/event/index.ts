import type { FastifyInstance } from "fastify";
import { registerEventDatesRoutes } from "./dates.js";
import { registerOnboardingConfigRoutes } from "./onboarding-config.js";
import { scheduleEventReminders } from "./reminders.js";
import { registerEventRoutes } from "./routes.js";

/** H45, H47 */
export async function registerEventModule(app: FastifyInstance): Promise<void> {
  registerEventRoutes(app);
  registerEventDatesRoutes(app);
  registerOnboardingConfigRoutes(app);
  await scheduleEventReminders();
}
