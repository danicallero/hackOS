import type { FastifyInstance } from "fastify";
import { registerHelpdeskRoutes } from "./routes.js";

/** H61-H67 */
export async function registerHelpdeskModule(app: FastifyInstance): Promise<void> {
  registerHelpdeskRoutes(app);
}
