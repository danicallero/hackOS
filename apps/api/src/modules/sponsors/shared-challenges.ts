import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import { getRequestAuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { translationsOf } from "../challenges/translations.js";
import { requireSponsorPortalAccess } from "./access.js";
import { isSponsorPageShared } from "./pages.js";

const params = z.object({ id: z.coerce.number().int().positive() });

const requireSharedChallenges: preHandlerHookHandler = async (request) => {
  const manager = await userHasCapability(
    getRequestAuthorizationContext(request),
    CAPABILITIES.SPONSORS_MANAGE,
  );
  if (!manager && !(await isSponsorPageShared("challenges"))) {
    throw new ForbiddenError("Challenges are not visible to other companies");
  }
};

/** H71: an explicit projection, so judging and operational columns can never leak through it. */
async function listOtherCompanyChallenges(userId: number, challengeId: number | null) {
  const { rows } = await pool.query(
    `SELECT c.id, ent.id AS "enterpriseId", ent.name AS "enterpriseName", c.title, c.title_i18n,
            c.description, c.description_i18n, c.criteria, c.criteria_i18n, c.prizes
       FROM challenges c
       JOIN sponsors author ON author.id = c.author
       JOIN enterprises ent ON ent.id = author.enterprise_id
      WHERE c.event_key = current_edition() AND c.is_test_account = $1
        AND ($3::int IS NULL OR c.id = $3)
        AND NOT EXISTS (
          SELECT 1 FROM sponsors mine WHERE mine.enterprise_id = ent.id AND mine.user_id = $2
        )
      ORDER BY c.id`,
    [await isSyntheticOperator(pool, userId), userId, challengeId],
  );
  return rows.map((row) => ({
    ...row,
    id: Number(row.id),
    enterpriseId: Number(row.enterpriseId),
    title: translationsOf(row.title_i18n, row.title),
    description: translationsOf(row.description_i18n, row.description),
    criteria: translationsOf(row.criteria_i18n, row.criteria),
  }));
}

export function registerSharedChallengeRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const options = {
    ...access({ kind: "contextual", policy: "sponsor-portal-access" }),
    preHandler: [requireSponsorPortalAccess, requireSharedChallenges],
  };
  r.get(
    "/api/sponsor-challenges",
    {
      ...options,
      schema: {
        summary: "List other companies' challenges",
        description:
          "Returns the public-facing content and prizes of other companies' challenges in the viewed edition, hidden ones included, without judging or operational data. Representatives need the challenges page to be shared; sponsor managers always can (H71).",
      },
    },
    async (req) => ({
      challenges: await listOtherCompanyChallenges(req.userId as number, null),
    }),
  );
  r.get(
    "/api/sponsor-challenges/:id",
    {
      ...options,
      schema: {
        params,
        summary: "Read another company's challenge",
        description:
          "Read-only view of one of the challenges listed by GET /api/sponsor-challenges. The caller's own, unknown and other-edition challenges are not found (H71).",
      },
    },
    async (req) => {
      const [challenge] = await listOtherCompanyChallenges(req.userId as number, req.params.id);
      if (!challenge)
        throw new NotFoundError("Challenge not found", { challengeId: req.params.id });
      return challenge;
    },
  );
}
