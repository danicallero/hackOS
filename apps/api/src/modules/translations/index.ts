import { CAPABILITIES } from "@hackos/shared/capabilities";
import {
  reviewedPairsSchema,
  TRANSLATION_CAPABILITIES,
  translateRequestSchema,
} from "@hackos/shared/translation";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { getRequestAuthorizationContext, userHasAnyCapability } from "../../lib/capabilities.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import { routeAccessOption as routeAccess } from "../../lib/route-policy.js";
import { UnauthorizedError } from "../../runtime/errors.js";
import { requireSponsorPortalAccess } from "../sponsor-access/access.js";
import { recordReview } from "./memory.js";
import { isTranslationAvailable } from "./provider/index.js";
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
          "Remembers which original each approved text translates, so a later change of the original marks it as outdated and the same original gets the reviewed wording. Wording from company representatives is never suggested to others. Audited when it adds something; repeating it converges (H50, H53).",
      },
    },
    async (req) => {
      const origin = (await isStaffWriter(req)) ? "staff" : "sponsor";
      if (req.userId == null) throw new UnauthorizedError();
      await recordReview(
        req.userId,
        req.body.pairs.map((pair) => ({ ...pair, origin, isWhole: true })),
      );
      return { recorded: req.body.pairs.length };
    },
  );
}
