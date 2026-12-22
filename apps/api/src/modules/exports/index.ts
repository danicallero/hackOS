import type { FastifyInstance } from "fastify";
import "./worker.js"; // Importing registers the BullMQ processor.
import { registerApplicationBatchExportRoutes } from "./application-batch.routes.js";
import { registerLogisticsExportRoutes } from "./logistics.routes.js";
import { registerOperationalRoutes } from "./operational.routes.js";
import { registerWorkflowRoutes } from "./workflow.routes.js";

/** H54/H56 */
export async function registerExportsModule(app: FastifyInstance): Promise<void> {
  registerWorkflowRoutes(app);
  registerOperationalRoutes(app);
  registerApplicationBatchExportRoutes(app);
  registerLogisticsExportRoutes(app);
}
