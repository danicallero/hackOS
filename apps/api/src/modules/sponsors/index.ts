import type { FastifyInstance } from "fastify";
import { registerEnterpriseChangeRoutes } from "./changes.js";
import { registerMerchRoutes } from "./merch.js";
import { registerMerchHistoryRoutes } from "./merch-history.js";
import { registerSponsorPageRoutes } from "./pages.js";
import { registerSponsorRoutes } from "./routes.js";
import { registerSharedChallengeRoutes } from "./shared-challenges.js";

/**
 * WS-G — sponsor (enterprise) management and public reveal (H43-H45): profile
 * with logo object storage and display priority, an on/off + scheduled
 * visibility window, and the anonymous public logo grid.
 */
export async function registerSponsorsModule(app: FastifyInstance): Promise<void> {
  registerSponsorRoutes(app);
  registerMerchRoutes(app);
  registerSponsorPageRoutes(app);
  registerSharedChallengeRoutes(app);
  registerMerchHistoryRoutes(app);
  registerEnterpriseChangeRoutes(app);
}
