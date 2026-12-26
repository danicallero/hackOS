import type { FastifyInstance } from "fastify";
import { config } from "../../config.js";
import { registerEntriesRoutes } from "./entries.routes.js";
import { registerQueueGroupRoutes } from "./groups.routes.js";
import { registerJudgingRoutes } from "./judging.routes.js";
import { registerOperationsRoutes } from "./operations.routes.js";
import { registerPlannerRoutes } from "./planner.routes.js";
import { scheduleQueuePump } from "./pump.js";
import { registerReadsRoutes } from "./reads.routes.js";
import { registerQueueResetRoutes } from "./reset.routes.js";
import { registerRoomsRoutes } from "./rooms.routes.js";
import { registerTimingRoutes } from "./timing.routes.js";

/**
 * H29-H42. The pump's repeatable job is not scheduled under test, where pumpTick() is
 * called directly.
 */
export async function registerQueueModule(app: FastifyInstance): Promise<void> {
  registerTimingRoutes(app);
  registerRoomsRoutes(app);
  registerQueueGroupRoutes(app);
  registerEntriesRoutes(app);
  registerJudgingRoutes(app);
  registerOperationsRoutes(app);
  registerPlannerRoutes(app);
  registerReadsRoutes(app);
  registerQueueResetRoutes(app);

  if (!config.isTest) {
    await scheduleQueuePump();
  }
}
