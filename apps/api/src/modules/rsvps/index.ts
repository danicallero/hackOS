import type { FastifyInstance } from "fastify";
import { registerEnterpriseRsvpRoutes } from "./enterprise.routes.js";
import { registerPeopleRsvpRoutes } from "./people.routes.js";
import { registerRsvpRoutes } from "./routes.js";

/**
 * Per-activity RSVPs: organizer settings (schedule:manage), attendee answers,
 * staff corrections, per-person views for companies and logistics, and
 * logistics headcounts. Meal-plan routes under identity and logistics are facades over this module.
 */
export function registerRsvpsModule(app: FastifyInstance): void {
  registerRsvpRoutes(app);
  registerEnterpriseRsvpRoutes(app);
  registerPeopleRsvpRoutes(app);
}
