import type { FastifyInstance } from "fastify";
import { registerReportRoutes } from "./routes.js";

/** H18 */
export function registerReportsModule(app: FastifyInstance): void {
  registerReportRoutes(app);
}
