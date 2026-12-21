import type { FastifyInstance } from "fastify";
import { registerEnterpriseRsvpRoutes } from "./enterprise.routes.js";
import { registerPeopleRsvpRoutes } from "./people.routes.js";
import { registerRsvpRoutes } from "./routes.js";

/** Identity and logistics meal-plan routes are facades over this module. */
export function registerRsvpsModule(app: FastifyInstance): void {
  registerRsvpRoutes(app);
  registerEnterpriseRsvpRoutes(app);
  registerPeopleRsvpRoutes(app);
}
