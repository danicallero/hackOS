import type { FastifyInstance } from "fastify";
import { registerEditionRoutes } from "./routes.js";

/** See docs/features/editions.md. */
export async function registerEditionsModule(app: FastifyInstance): Promise<void> {
  registerEditionRoutes(app);
}
