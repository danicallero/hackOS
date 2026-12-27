import type { FastifyInstance } from "fastify";
import { registerCampaignAssetRoutes } from "./asset-routes.js";
import { registerCampaignPieceRoutes } from "./piece-routes.js";
import { registerCampaignRoutes } from "./routes.js";

export async function registerCampaignsModule(app: FastifyInstance): Promise<void> {
  registerCampaignRoutes(app);
  registerCampaignPieceRoutes(app);
  registerCampaignAssetRoutes(app);
}
