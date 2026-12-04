import type { FastifyInstance } from "fastify";
// Side-effecting import: registers the expirer BullMQ processor at import time
// (src/lib/queues.ts convention — "never instantiate BullMQ directly").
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

/**
 * WS-A2: inscripción / applications (H11-H15, H27, H56). Routes plus the spot
 * confirmation expirer (plan/07 §5.2). The application state machine
 * (draft -> review -> accepted|rejected; accepted -> confirmed|declined|
 * expired, plus an auditable decision-maker return to draft) lives in service.ts.
 */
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
