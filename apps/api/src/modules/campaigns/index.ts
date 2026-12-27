import type { FastifyInstance } from "fastify";
import { registerCampaignAssetRoutes } from "./asset-routes.js";
import { registerCampaignDeliveryRoutes } from "./delivery-routes.js";
import { registerDiscordRoutes } from "./discord-routes.js";
import { scheduleDiscordSponsors } from "./discord-sponsors/roles.js";
import { registerDiscordSponsorRoutes } from "./discord-sponsors/routes.js";
import { registerCampaignEmailEventRoutes } from "./email-event-routes.js";
import { registerCampaignEmailRoutes } from "./email-routes.js";
import { registerCampaignPieceRoutes } from "./piece-routes.js";
import { registerCampaignPublicationRoutes } from "./publication-routes.js";
import { scheduleCampaignPublications } from "./publication-worker.js";
import { registerCampaignRenderRoutes } from "./render-routes.js";
import { scheduleCampaignRenders } from "./render-worker.js";
import { registerCampaignRoutes } from "./routes.js";
import { registerCampaignScheduledSendRoutes } from "./scheduled-send-routes.js";
import { scheduleCampaignScheduledSends } from "./scheduled-send-worker.js";
import { registerCampaignSendRoutes } from "./send-routes.js";
import { registerSocialWebhook } from "./social-webhook.js";

export async function registerCampaignsModule(app: FastifyInstance): Promise<void> {
  registerCampaignRoutes(app);
  registerCampaignPieceRoutes(app);
  registerCampaignAssetRoutes(app);
  registerCampaignRenderRoutes(app);
  registerCampaignDeliveryRoutes(app);
  registerCampaignEmailRoutes(app);
  registerCampaignSendRoutes(app);
  registerCampaignScheduledSendRoutes(app);
  registerCampaignPublicationRoutes(app);
  registerDiscordRoutes(app);
  await registerCampaignEmailEventRoutes(app);
  await registerSocialWebhook(app);
  await registerDiscordSponsorRoutes(app);
  await scheduleCampaignRenders();
  await scheduleCampaignScheduledSends();
  await scheduleCampaignPublications();
  await scheduleDiscordSponsors();
}
