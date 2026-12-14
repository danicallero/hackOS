import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import { requireEnterpriseAccess } from "../sponsors/access.js";
import { enterpriseRsvps } from "./enterprise.js";

const enterpriseParam = { source: "params", field: "id" } as const;

export function registerEnterpriseRsvpRoutes(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.get(
    "/api/enterprises/:id/rsvps",
    {
      preHandler: requireEnterpriseAccess(enterpriseParam),
      config: routeAccess({
        kind: "contextual",
        policy: "enterprise-access",
        resource: enterpriseParam,
      }),
      schema: {
        params: z.object({ id: z.coerce.number().int().positive() }),
        summary: "A company's members and their RSVPs",
        description:
          "For any member of this company (403 `not_enterprise_member` otherwise, including " +
          "sponsors:manage holders who are not linked to it). Every active member with the RSVPs offered to them " +
          "(same eligibility as GET /api/me/rsvps, meals or not), names in the caller's language. Read-only: " +
          "each person answers through their own RSVP. Carries names and answers only, never food " +
          "intolerances, dietary notes or other personal data.",
        response: {
          200: z.object({
            members: z.array(
              z.object({
                userId: z.number(),
                name: z.string().nullable(),
                surname: z.string().nullable(),
                items: z.array(
                  z.object({
                    activityId: z.number(),
                    name: z.string(),
                    date: z.string(),
                    startsAt: z.string(),
                    isMeal: z.boolean(),
                    answer: z.enum(["yes", "no", "unsure"]).nullable(),
                  }),
                ),
              }),
            ),
          }),
        },
      },
    },
    async (req) => enterpriseRsvps(req.userId as number, req.params.id),
  );
}
