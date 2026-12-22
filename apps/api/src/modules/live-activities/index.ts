import type { FastifyInstance } from "fastify";
import { registerLiveActivityRoutes } from "./routes.js";
import { scheduleLiveActivitiesWorker } from "./worker.js";

/** #966, H38, H25, H26 */
export async function registerLiveActivitiesModule(app: FastifyInstance): Promise<void> {
  registerLiveActivityRoutes(app);
  await scheduleLiveActivitiesWorker();
}
