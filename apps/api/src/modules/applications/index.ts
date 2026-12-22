import type { FastifyInstance } from "fastify";
// Side-effect import: registers the expirer's BullMQ processor.
import "./expirer.js";
import { registerAdminRoutes } from "./admin.routes.js";
import { registerConfirmRoutes } from "./confirm.routes.js";
import { registerDuplicateRoutes } from "./duplicates.routes.js";
import { scheduleExpirer } from "./expirer.js";
import { registerFilesExportRoutes } from "./files-export.routes.js";
import { registerLateGrantRoutes } from "./late-grants.routes.js";
import { registerMeRoutes } from "./me.routes.js";
import { registerReviewRoutes } from "./review.routes.js";
import { registerUploadRoutes } from "./upload.routes.js";

/** Applications (H11-H15, H27, H56). */
export async function registerApplicationsModule(app: FastifyInstance): Promise<void> {
  registerAdminRoutes(app);
  registerLateGrantRoutes(app);
  registerMeRoutes(app);
  registerReviewRoutes(app);
  registerConfirmRoutes(app);
  registerDuplicateRoutes(app);
  registerUploadRoutes(app);
  registerFilesExportRoutes(app);

  await scheduleExpirer();
}
