import type { FastifyInstance } from "fastify";
import { registerStatisticsRoutes } from "./routes.js";

/** H27 */
export async function registerStatisticsModule(app: FastifyInstance): Promise<void> {
  registerStatisticsRoutes(app);
}
