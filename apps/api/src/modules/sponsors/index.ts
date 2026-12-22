import type { FastifyInstance } from "fastify";
import { registerSponsorPageRoutes } from "../sponsor-access/pages.js";
import { registerEnterpriseRsvpRoutes } from "./enterprise.routes.js";
import { registerMerchRoutes } from "./merch.js";
import { registerMerchHistoryRoutes } from "./merch-history.js";
import { registerRepresentativeInviteRoutes } from "./representative-invites.js";
import { registerSponsorRoutes } from "./routes.js";
import { registerSharedChallengeRoutes } from "./shared-challenges.js";
import { registerSponsorSlotRoutes } from "./sponsor-slot-routes.js";

/** Sponsor management and public reveal (H43-H45). */
export async function registerSponsorsModule(app: FastifyInstance): Promise<void> {
  registerSponsorRoutes(app);
  registerSponsorSlotRoutes(app);
  registerEnterpriseRsvpRoutes(app);
  registerRepresentativeInviteRoutes(app);
  registerMerchRoutes(app);
  registerSponsorPageRoutes(app);
  registerSharedChallengeRoutes(app);
  registerMerchHistoryRoutes(app);
}
