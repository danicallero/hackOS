import type { FastifyInstance } from "fastify";
import { registerCampaignAssetRoutes } from "./asset-routes.js";
import { registerCampaignDeliveryRoutes } from "./delivery-routes.js";
import { registerCampaignEmailEventRoutes } from "./email-event-routes.js";
import { registerCampaignEmailRoutes } from "./email-routes.js";
import { registerCampaignPieceRoutes } from "./piece-routes.js";
import { registerCampaignRenderRoutes } from "./render-routes.js";
import { scheduleCampaignRenders } from "./render-worker.js";
import { registerCampaignRoutes } from "./routes.js";
import { registerCampaignScheduledSendRoutes } from "./scheduled-send-routes.js";
import { scheduleCampaignScheduledSends } from "./scheduled-send-worker.js";
import { registerCampaignSendRoutes } from "./send-routes.js";

export async function registerCampaignsModule(app: FastifyInstance): Promise<void> {
  registerCampaignRoutes(app);
  registerCampaignPieceRoutes(app);
  registerCampaignAssetRoutes(app);
  registerCampaignRenderRoutes(app);
  registerCampaignDeliveryRoutes(app);
  registerCampaignEmailRoutes(app);
  registerCampaignSendRoutes(app);
  registerCampaignScheduledSendRoutes(app);
  await registerCampaignEmailEventRoutes(app);
  await scheduleCampaignRenders();
  await scheduleCampaignScheduledSends();
}
