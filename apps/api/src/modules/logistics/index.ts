import type { FastifyInstance } from "fastify";
import { registerIntoleranceRoutes } from "./intolerances.js";
import { registerLogisticsRoutes } from "./routes.js";
// Importing registers the BullMQ processors.
import "./presence-closer.js";
import { schedulePresenceEventEndCloser } from "./presence-closer.js";
import "./schedule-publisher.js";
import { registerDegreeRoutes } from "./degrees.js";
import { scheduleSchedulePublisher } from "./schedule-publisher.js";
import { registerUniversityRoutes } from "./universities.js";

/**
 * H22-H27: scanners are offline-first, so every mutating scan is replay-safe and the server
 * confirmation is the source of truth.
 */
export async function registerLogisticsModule(app: FastifyInstance): Promise<void> {
  registerLogisticsRoutes(app);
  registerIntoleranceRoutes(app);
  registerUniversityRoutes(app);
  registerDegreeRoutes(app);

  await scheduleSchedulePublisher();
  await schedulePresenceEventEndCloser();
}
