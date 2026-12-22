import type { FastifyInstance } from "fastify";
import { registerIntoleranceRoutes } from "./intolerances.js";
import { registerLogisticsRoutes } from "./routes.js";
import { registerSponsorSlotRoutes } from "./sponsor-slot-routes.js";
import { registerWalletAdminRoutes } from "./wallet-admin.routes.js";
import { scheduleWalletOperations } from "./wallet-operations.js";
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
  registerSponsorSlotRoutes(app);
  registerWalletAdminRoutes(app);
  await scheduleWalletOperations();
  registerIntoleranceRoutes(app);
  registerUniversityRoutes(app);
  registerDegreeRoutes(app);

  await scheduleSchedulePublisher();
  await schedulePresenceEventEndCloser();
}
