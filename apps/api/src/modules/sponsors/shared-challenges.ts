import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { pool } from "../../db/pool.js";
import { getRequestAuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { translationsOf } from "../../lib/translations.js";
import { ForbiddenError } from "../../runtime/errors.js";
import { requireSponsorPortalAccess } from "../sponsor-access/access.js";
import { isSponsorPageShared } from "../sponsor-access/pages.js";

const requireSharedChallenges: preHandlerHookHandler = async (request) => {
  const manager = await userHasCapability(
    getRequestAuthorizationContext(request),
    CAPABILITIES.SPONSORS_MANAGE,
  );
  if (!manager && !(await isSponsorPageShared("challenges"))) {
    throw new ForbiddenError("Challenges are not visible to other companies");
  }
};

/** H71: explicit projection so criteria, judging and operational columns cannot leak. */
async function listOtherCompanyChallenges(userId: number) {
  const { rows } = await pool.query(
    `SELECT c.id, ent.id AS "enterpriseId", ent.name AS "enterpriseName", c.title, c.title_i18n,
            c.description, c.description_i18n, c.prizes, c.observations
       FROM challenges c
       JOIN sponsors author ON author.id = c.author
       JOIN enterprises ent ON ent.id = author.enterprise_id
      WHERE c.event_key = current_edition() AND c.is_test_account = $1
        AND NOT EXISTS (
          SELECT 1 FROM sponsors mine WHERE mine.enterprise_id = ent.id AND mine.user_id = $2
        )
      ORDER BY c.id`,
    [await isSyntheticOperator(pool, userId), userId],
  );
  return rows.map((row) => ({
    ...row,
    id: Number(row.id),
    enterpriseId: Number(row.enterpriseId),
    title: translationsOf(row.title_i18n, row.title),
    description: translationsOf(row.description_i18n, row.description),
  }));
}

export function registerSharedChallengeRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.get(
    "/api/sponsor-challenges",
    {
      ...access({ kind: "contextual", policy: "sponsor-portal-access" }),
      preHandler: [requireSponsorPortalAccess, requireSharedChallenges],
      schema: {
        summary: "List other companies' challenges",
        description:
          "Returns the title, description, prizes and observations of other companies' challenges in the viewed edition, unrevealed ones included, without criteria, judging or operational data. Representatives need the challenges page to be shared; sponsor managers always can (H71).",
      },
    },
    async (req) => ({
      challenges: await listOtherCompanyChallenges(req.userId as number),
    }),
  );
}
