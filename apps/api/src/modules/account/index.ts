import type { FastifyInstance } from "fastify";
import { registerInviteRoutes } from "./routes/invites.js";
import { registerMealPlanRoutes } from "./routes/meal-plan.js";
import { registerPhotoRoutes } from "./routes/photo.js";
import { registerProfileRoutes } from "./routes/profile.js";

export function registerAccountModule(app: FastifyInstance): void {
  registerProfileRoutes(app);
  registerPhotoRoutes(app);
  registerMealPlanRoutes(app);
  registerInviteRoutes(app);
}
