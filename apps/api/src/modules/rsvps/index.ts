import type { FastifyInstance } from "fastify";
import { registerMealPlanRoutes } from "./meal-plan.routes.js";
import { registerPeopleRsvpRoutes } from "./people.routes.js";
import { registerRsvpRoutes } from "./routes.js";

export function registerRsvpsModule(app: FastifyInstance): void {
  registerRsvpRoutes(app);
  registerMealPlanRoutes(app);
  registerPeopleRsvpRoutes(app);
}
