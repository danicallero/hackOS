import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { requireCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import {
  grantLateSubmission,
  listLateGrants,
  revokeLateSubmission,
  searchLateGrantCandidates,
} from "./late-grants.js";
import {
  idParamSchema,
  lateGrantCandidatesQuerySchema,
  lateGrantParamsSchema,
  lateGrantSchema,
} from "./schemas.js";

/** H10/H12 */
export function registerLateGrantRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const guard = requireCapability(CAPABILITIES.APPLICATIONS_DECIDE);
  const config = routeAccess({ kind: "capability", capability: CAPABILITIES.APPLICATIONS_DECIDE });

  r.get(
    "/api/applications/:id/late-grants",
    {
      preHandler: guard,
      config,
      schema: {
        summary: "List late submission permits",
        description:
          "Accounts allowed to submit this form outside its window and not yet done so, including expired permits (H10).",
        params: idParamSchema,
      },
    },
    async (req) => ({ grants: await listLateGrants(req.userId as number, req.params.id) }),
  );

  r.get(
    "/api/applications/:id/late-grants/candidates",
    {
      preHandler: guard,
      config,
      schema: {
        summary: "Search accounts that can get a late submission permit",
        description:
          "Up to 20 active accounts matching name or email that have no response to this form or only a draft (H10).",
        params: idParamSchema,
        querystring: lateGrantCandidatesQuerySchema,
      },
    },
    async (req) => ({
      users: await searchLateGrantCandidates(req.userId as number, req.params.id, req.query.q),
    }),
  );

  r.put(
    "/api/applications/:id/late-grants/:userId",
    {
      preHandler: [guard, idempotencyGuard],
      config,
      schema: {
        summary: "Let an account submit outside the window",
        description:
          "Creates or updates the permit for one account and one form (H10, H12). An update keeps the `auto_accept` or `expires_at` it leaves out; a new permit starts without either. The account submits once, skipping the window and the waitlist; the response goes to review, or with auto_accept receives the acceptance and confirmation link. 409 if it already submitted.",
        params: lateGrantParamsSchema,
        body: lateGrantSchema,
      },
    },
    async (req, reply) => {
      await grantLateSubmission(req.userId as number, req.params.id, req.params.userId, req.body);
      return reply.code(204).send();
    },
  );

  r.delete(
    "/api/applications/:id/late-grants/:userId",
    {
      preHandler: [guard, idempotencyGuard],
      config,
      schema: {
        summary: "Revoke a late submission permit",
        description:
          "Removes the permit (H10). The account's draft is kept but cannot be submitted while the window is closed.",
        params: lateGrantParamsSchema,
      },
    },
    async (req, reply) => {
      await revokeLateSubmission(req.userId as number, req.params.id, req.params.userId);
      return reply.code(204).send();
    },
  );
}
