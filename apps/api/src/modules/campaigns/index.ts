import type { FastifyInstance } from "fastify";
import { registerCampaignAssetRoutes } from "./asset-routes.js";
import { registerCampaignDeliveryRoutes } from "./delivery-routes.js";
import { registerCampaignEmailRoutes } from "./email-routes.js";
import { registerCampaignPieceRoutes } from "./piece-routes.js";
import { registerCampaignPublicationRoutes } from "./publication-routes.js";
import { scheduleCampaignPublications } from "./publication-worker.js";
import { registerCampaignRenderRoutes } from "./render-routes.js";
import { scheduleCampaignRenders } from "./render-worker.js";
import { registerCampaignRoutes } from "./routes.js";
import { registerCampaignSendRoutes } from "./send-routes.js";
import { registerSocialWebhook } from "./social-webhook.js";

export async function registerCampaignsModule(app: FastifyInstance): Promise<void> {
  registerCampaignRoutes(app);
  registerCampaignPieceRoutes(app);
  registerCampaignAssetRoutes(app);
  registerCampaignRenderRoutes(app);
  registerCampaignDeliveryRoutes(app);
  registerCampaignPublicationRoutes(app);
  registerCampaignEmailRoutes(app);
  registerCampaignSendRoutes(app);
  await registerSocialWebhook(app);
  await scheduleCampaignRenders();
  await scheduleCampaignPublications();
}
