import { CAPABILITIES } from "@hackos/shared/capabilities";
import {
  approveTranslationsSchema,
  reviewedPairsSchema,
  TRANSLATION_CAPABILITIES,
  translateRequestSchema,
} from "@hackos/shared/translation";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { pool } from "../../db/pool.js";
import {
  getRequestAuthorizationContext,
  requireAnyCapability,
  userHasAnyCapability,
} from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import { routeAccessOption as routeAccess } from "../../lib/route-policy.js";
import { requireSponsorPortalAccess } from "../sponsors/access.js";
import { rememberPairs } from "./memory.js";
import { isTranslationAvailable } from "./provider/index.js";
import { approveTranslations, listTranslatableContent } from "./review.js";
import { suggestTranslations } from "./service.js";

/** Wallet alerts are written in every language but never stored as content. */
const WRITER_CAPABILITIES = [...TRANSLATION_CAPABILITIES, CAPABILITIES.WALLET_MANAGE];

const isStaffWriter = (req: FastifyRequest): Promise<boolean> =>
  userHasAnyCapability(getRequestAuthorizationContext(req), WRITER_CAPABILITIES);

/** Whoever edits multilingual content: staff by capability, representatives by their company (H44). */
async function requireTranslationWriter(req: FastifyRequest): Promise<void> {
  if (req.userId != null && (await isStaffWriter(req))) return;
  await requireSponsorPortalAccess(req);
}

/** H50 */
export function registerTranslationsModule(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  // The memory is global, so writing to it never touches the viewed edition.
  const writer = {
    kind: "contextual",
    policy: "translation-writer",
    edition: "global",
    emailVerification: "none",
  } as const;
  const review = { kind: "capability", anyOf: TRANSLATION_CAPABILITIES } as const;
  const requireReviewer = requireAnyCapability(...TRANSLATION_CAPABILITIES);

  r.get(
    "/api/translations/availability",
    {
      ...routeAccess(writer),
      preHandler: requireTranslationWriter,
      schema: {
        summary: "Whether automatic translation is configured",
        description:
          "Clients hide the translate action when no provider is configured; every text can still be written by hand in each language (H50).",
      },
    },
    async () => ({ available: isTranslationAvailable() }),
  );

  r.post(
    "/api/translations/suggest",
    {
      ...routeAccess(writer),
      preHandler: [
        requireTranslationWriter,
        rateLimitGuard("translations-suggest", { windowSeconds: 60, max: 30 }, keyByUser),
      ],
      schema: {
        body: translateRequestSchema,
        summary: "Suggest translations for blank or outdated languages",
        description:
          "Takes the es/gl/en values of each text and returns, per text, the language it was written in, which languages are `missing` or `outdated` (a known translation of an earlier original) and a suggestion for each of them, plus any language listed in `retranslate`. `source` forces the language to translate from, when it has text. Text typed by a person is never replaced and nothing is saved in any record: a person approves each suggestion first. Markdown markers, code, URLs and placeholders are kept locally and only prose reaches the provider; repeated text comes from the translation memory. 503 when the provider is missing or fails (H50).",
      },
    },
    async (req) => ({ texts: await suggestTranslations(req.body.texts) }),
  );

  r.post(
    "/api/translations/reviewed",
    {
      ...routeAccess(writer),
      preHandler: requireTranslationWriter,
      schema: {
        body: reviewedPairsSchema,
        summary: "Record translations approved inside a form",
        description:
          "Remembers which original each approved text translates, so a later change of the original marks it as outdated and the same original gets the reviewed wording. Wording from company representatives is never suggested to others. Repeating it converges (H50).",
      },
    },
    async (req) => {
      const origin = (await isStaffWriter(req)) ? "staff" : "sponsor";
      await rememberPairs(
        pool,
        req.body.pairs.map((pair) => ({ ...pair, origin, isWhole: true })),
      );
      return { recorded: req.body.pairs.length };
    },
  );

  r.get(
    "/api/translations/content",
    {
      ...routeAccess(review),
      preHandler: requireReviewer,
      schema: {
        summary: "List multilingual content with its translation state",
        description:
          "Every stored multilingual text the caller may edit in the viewed edition (announcements still to be read, schedule, RSVP questions, challenges and their judging panels, companies, sponsor activities, pages and FAQ, application and project forms, certificates, onboarding and food intolerances), grouped by record, with its missing and outdated languages. Generates nothing (H50).",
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
