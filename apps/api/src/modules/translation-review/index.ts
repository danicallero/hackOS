import { approveTranslationsSchema, TRANSLATION_CAPABILITIES } from "@hackos/shared/translation";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { getRequestAuthorizationContext, requireAnyCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessOption as routeAccess } from "../../lib/route-policy.js";
import { approveTranslations, listTranslatableContent } from "./review.js";

/** H50 */
export function registerTranslationReviewModule(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const review = { kind: "capability", anyOf: TRANSLATION_CAPABILITIES } as const;
  const requireReviewer = requireAnyCapability(...TRANSLATION_CAPABILITIES);

  r.get(
    "/api/translations/content",
    {
      ...routeAccess(review),
      preHandler: requireReviewer,
      schema: {
        summary: "List multilingual content with its translation state",
        description:
          "Every stored multilingual text the caller may edit in the viewed edition (announcements still to be read, schedule, judging rooms, RSVP questions, challenges and their judging panels, companies, sponsor activities, pages and FAQ, application and project forms, certificates, onboarding and food intolerances), grouped by record, with its missing and outdated languages. Generates nothing (H50).",
      },
    },
    async (req) => ({ items: await listTranslatableContent(getRequestAuthorizationContext(req)) }),
  );

  r.post(
    "/api/translations/approve",
    {
      ...routeAccess(review),
      preHandler: [requireReviewer, idempotencyGuard],
      schema: {
        body: approveTranslationsSchema,
        summary: "Approve translations of a stored record",
        description:
          "Saves reviewed texts in one record, under the capability, locks, validation and audit of its own module. 409 `translation_changed` when the original or the translation is no longer what the reviewer saw; nothing is saved then. Approving an outdated translation unchanged only records that it still fits. Announcements are saved a whole language at a time (400 `translation_language_incomplete`) (H50, H53).",
      },
    },
    async (req) => {
      await approveTranslations(getRequestAuthorizationContext(req), req.body);
      return { approved: req.body.changes.length };
    },
  );
}
