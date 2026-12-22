import type { FastifyInstance } from "fastify";
import { registerMerchRoutes } from "./merch.js";
import { registerMerchHistoryRoutes } from "./merch-history.js";
import { registerSponsorPageRoutes } from "./pages.js";
import { registerRepresentativeInviteRoutes } from "./representative-invites.js";
import { registerSponsorRoutes } from "./routes.js";
import { registerSharedChallengeRoutes } from "./shared-challenges.js";

/** Sponsor management and public reveal (H43-H45). */
export async function registerSponsorsModule(app: FastifyInstance): Promise<void> {
  registerSponsorRoutes(app);
  registerRepresentativeInviteRoutes(app);
  registerMerchRoutes(app);
  registerSponsorPageRoutes(app);
  registerSharedChallengeRoutes(app);
  registerMerchHistoryRoutes(app);
}
