import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireCapability } from "../../lib/capabilities.js";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import { requireEnterpriseAccess } from "../sponsors/access.js";
import { allEnterpriseRsvps, enterpriseRsvps } from "./enterprise.js";

const enterpriseParam = { source: "params", field: "id" } as const;

export const rsvpMember = z.object({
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
});
const members = z.array(rsvpMember);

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
        response: { 200: z.object({ members }) },
      },
    },
    async (req) => enterpriseRsvps(req.userId as number, req.params.id),
  );

  api.get(
    "/api/logistics/rsvps/enterprises",
    {
      preHandler: requireCapability(CAPABILITIES.LOGISTICS_STATS),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.LOGISTICS_STATS }),
      schema: {
        summary: "Every company's members and their RSVPs",
        description:
          "The view of GET /api/enterprises/:id/rsvps for all companies of the viewed edition, by name, including " +
          "those without members (H43, H55). Same eligibility and fields: names and answers only, never food " +
          "intolerances, dietary notes or other personal data. Read-only, and within the review-fixture boundary. " +
          "Requires logistics statistics access, like the per-person RSVP list.",
        response: {
          200: z.object({
            enterprises: z.array(z.object({ id: z.number(), name: z.string(), members })),
          }),
        },
      },
    },
    async (req) => allEnterpriseRsvps(req.userId as number),
  );
}
