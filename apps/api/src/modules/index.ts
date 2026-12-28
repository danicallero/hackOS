import type { FastifyInstance } from "fastify";
import { registerAccountModule } from "./account/index.js";
import { registerAccountRemovalModule } from "./account-removal/index.js";
import { registerApplicationsModule } from "./applications/index.js";
import { registerBrandModule } from "./brand/index.js";
import { registerCampaignsModule } from "./campaigns/index.js";
import { registerCertificatesModule } from "./certificates/index.js";
import { registerChallengesModule } from "./challenges/index.js";
import { registerDiaryModule } from "./diary/index.js";
import { registerDirectoryModule } from "./directory/index.js";
import { registerEditionsModule } from "./editions/index.js";
import { registerEventModule } from "./event/index.js";
import { registerExportsModule } from "./exports/index.js";
import { registerFormLibrariesModule } from "./form-libraries/index.js";
import { registerGithubModule } from "./github/index.js";
import { registerHelpdeskModule } from "./helpdesk/index.js";
import { registerIdentityModule } from "./identity/index.js";
import { registerLiveActivitiesModule } from "./live-activities/index.js";
import { registerLogisticsModule } from "./logistics/index.js";
import { registerNotificationsModule } from "./notifications/index.js";
import { registerOnboardingModule } from "./onboarding/index.js";
import { registerProjectsModule } from "./projects/index.js";
import { registerFixtureBoundaryGuard } from "./queue/fixture-boundary.js";
import { registerQueueModule } from "./queue/index.js";
import { registerRealtimeModule } from "./realtime/index.js";
import { registerRemindersModule } from "./reminders/index.js";
import { registerReportsModule } from "./reports/index.js";
import { registerRsvpsModule } from "./rsvps/index.js";
import { registerSponsorsModule } from "./sponsors/index.js";
import { registerStatisticsModule } from "./statistics/index.js";
import { registerTelemetryModule } from "./telemetry/index.js";
import { registerTranslationReviewModule } from "./translation-review/index.js";
import { registerTranslationsModule } from "./translations/index.js";
import { registerWalletModule } from "./wallet/index.js";

/** Keep the list alphabetical to limit merge conflicts. */
export async function registerModules(app: FastifyInstance): Promise<void> {
  // Registered first so it covers every module's routes (H18, H54).
  registerFixtureBoundaryGuard(app);
  registerAccountModule(app);
  registerAccountRemovalModule(app);
  await registerApplicationsModule(app);
  registerBrandModule(app); // #2138
  await registerCampaignsModule(app); // #1420
  registerCertificatesModule(app); // #1083
  await registerChallengesModule(app); // H44
  await registerDiaryModule(app); // #935
  await registerDirectoryModule(app);
  await registerEditionsModule(app); // H8, H53
  await registerEventModule(app); // H45, H47
  await registerExportsModule(app); // H54, H56
  registerFormLibrariesModule(app);
  await registerGithubModule(app);
  await registerHelpdeskModule(app); // H61-H67
  await registerIdentityModule(app); // H1-H10
  await registerLiveActivitiesModule(app); // H38, H25, H26, #966
  await registerLogisticsModule(app); // H22-H27
  await registerNotificationsModule(app); // H50-H53
  registerOnboardingModule(app); // H15, H2
  await registerProjectsModule(app); // H16-H17
  await registerQueueModule(app); // H29-H42
  registerRealtimeModule(app);
  await registerRemindersModule();
  registerReportsModule(app); // H18
  registerRsvpsModule(app); // #933
  await registerSponsorsModule(app); // H43-H45
  await registerStatisticsModule(app); // H27
  registerTelemetryModule(app); // H38, H41-H42, #544
  registerTranslationReviewModule(app); // H50
  registerTranslationsModule(app); // H50
  await registerWalletModule(app);
}
