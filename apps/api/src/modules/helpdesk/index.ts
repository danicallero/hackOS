import type { FastifyInstance } from "fastify";
import { registerDirectoryCvRoute } from "./directory-cv.routes.js";
import { registerHelpdeskRoutes } from "./routes.js";

/** H61-H67 */
export async function registerHelpdeskModule(app: FastifyInstance): Promise<void> {
  registerHelpdeskRoutes(app);
  registerDirectoryCvRoute(app);
}
