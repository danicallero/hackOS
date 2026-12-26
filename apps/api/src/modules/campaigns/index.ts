import type { FastifyInstance } from "fastify";
import { registerCampaignRoutes } from "./routes.js";

export async function registerCampaignsModule(app: FastifyInstance): Promise<void> {
  registerCampaignRoutes(app);
}
