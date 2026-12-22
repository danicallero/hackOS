import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { pool } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { requireCapability } from "../../lib/capabilities.js";
import { sendCsv } from "../../lib/csv.js";
import { routeAccessOption as routeAccess } from "../../lib/route-policy.js";
import { UnauthorizedError } from "../../runtime/errors.js";
import {
  mealPlanActivityParam,
  mealPlanExportQuery,
  mealPlanSummariesQuery,
  mealPlanSummariesResponse,
} from "./meal-plan-schemas.js";
import { exportMealPlanCsv, mealPlanSummaries } from "./meal-plans.js";

function actor(userId: number | null): number {
  if (userId == null) throw new UnauthorizedError();
  return userId;
}

export function registerMealPlanRoutes(app: FastifyInstance): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const stats = requireCapability(CAPABILITIES.LOGISTICS_STATS);
  const access = {
    stats: { kind: "capability", capability: CAPABILITIES.LOGISTICS_STATS } as const,
  };
  // #933

  typed.get(
    "/api/logistics/meal-plans",
    {
      ...routeAccess(access.stats),
      preHandler: stats,
      schema: {
        querystring: mealPlanSummariesQuery,
        summary: "Planned sponsor meal headcounts",
        description:
          "Per meal offered to sponsors (meal-kind activity whose attendance is asked of sponsors, ended meals included): how many sponsor representatives plan to attend, declined, or have not answered, plus the intolerance breakdown and the number with dietary notes among those attending. Aggregates only; excludes inactive and anonymized accounts, and counts only test accounts for a synthetic review operator (real ones otherwise). Hidden schedule entries are not offered. `activityId` narrows to one meal. Requires logistics statistics access.",
        response: { 200: mealPlanSummariesResponse },
      },
    },
    async (req) => ({ meals: await mealPlanSummaries(actor(req.userId), req.query.activityId) }),
  );

  typed.get(
    "/api/logistics/meal-plans/:activityId/export.csv",
    {
      ...routeAccess({ kind: "capability", capability: CAPABILITIES.MEAL_PLANS_EXPORT }),
      preHandler: requireCapability(CAPABILITIES.MEAL_PLANS_EXPORT),
      schema: {
        params: mealPlanActivityParam,
        querystring: mealPlanExportQuery,
        summary: "Export a meal's attendees for catering",
        description:
          "One row per sponsor representative planning to attend the meal: name, surname, enterprise, intolerances (labels in `language`, default es) and dietary notes. Carries per-person dietary data, so it requires the meal-plans:export capability and every download writes an `export` audit row. A synthetic review operator only sees test accounts. 404 when the activity is not a meal offered to sponsors.",
      },
    },
    async (req, reply) => {
      const actorId = actor(req.userId);
      const csv = await exportMealPlanCsv(actorId, req.params.activityId, req.query.language);
      await audit(pool, {
        actorId,
        entityType: "meal_plan_export",
        entityId: req.params.activityId,
        action: "export",
      });
      return sendCsv(reply, `meal-plan-${req.params.activityId}.csv`, csv);
    },
  );
}
