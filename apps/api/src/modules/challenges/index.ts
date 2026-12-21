import type { FastifyInstance } from "fastify";
import { registerChallengeRoutes } from "./routes.js";
import { scheduleScheduledVisibilityPublisher } from "./visibility-publisher.js";
// Importing registers the scheduled visibility processor.
import "./visibility-publisher.js";

/** H44. Challenges themselves are created by sponsor onboarding. */
export async function registerChallengesModule(app: FastifyInstance): Promise<void> {
  registerChallengeRoutes(app);
  await scheduleScheduledVisibilityPublisher();
}
