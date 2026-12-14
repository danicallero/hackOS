import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ATTENDANCE_KINDS } from "@hackos/shared/onboarding";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireCapability } from "../../lib/capabilities.js";
import { optionalPageQuery } from "../../lib/pagination.js";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import { requireEnterpriseAccess } from "../sponsors/access.js";
import { askedPeople } from "./asked-people.js";
import { enterpriseRsvps } from "./enterprise.js";

const enterpriseParam = { source: "params", field: "id" } as const;

const person = z.object({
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
export const groups = z.array(z.object({ id: z.number(), name: z.string() }));

export function registerPeopleRsvpRoutes(app: FastifyInstance): void {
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
        response: { 200: z.object({ members: z.array(person) }) },
      },
    },
    async (req) => enterpriseRsvps(req.userId as number, req.params.id),
  );

  api.get(
    "/api/logistics/rsvps/people",
    {
      preHandler: requireCapability(CAPABILITIES.LOGISTICS_STATS),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.LOGISTICS_STATS }),
      schema: {
        querystring: z.object(optionalPageQuery),
        summary: "Everyone asked an RSVP, with their answers",
        description:
          "Every attendee of the current edition who is offered at least one RSVP (same eligibility as GET /api/me/rsvps), " +
          "whatever their role: sponsors, mentors, judges, staff and, outside meals, participants (H43, H55). Each person " +
          "carries their attendance `kind`, their publicly visible `roles` (possibly none), their `enterprises` and one answer per RSVP offered; names follow the " +
          "caller's language. Never includes food intolerances, dietary notes or other personal data. Read-only, and " +
          "within the review-fixture boundary. Without `limit` everyone is returned; with `limit` (1..200) and `offset` " +
          "the response is one page ordered by surname plus `total`. Requires logistics statistics access.",
        response: {
          200: z.object({
            people: z.array(
              person.extend({
                kind: z.enum(ATTENDANCE_KINDS),
                roles: groups,
                enterprises: groups,
              }),
            ),
            total: z.number().optional(),
          }),
        },
      },
    },
    async (req) => askedPeople(req.userId as number, req.query),
  );
}
