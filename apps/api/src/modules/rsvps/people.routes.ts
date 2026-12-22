import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ATTENDANCE_KINDS } from "@hackos/shared/onboarding";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { getRequestAuthorizationContext, requireCapability } from "../../lib/capabilities.js";
import { optionalPageQuery } from "../../lib/pagination.js";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import { withPhotoUrls } from "../directory/photo-links.js";
import { askedPeople } from "./asked-people.js";
import { rsvpMember } from "./member-schema.js";

export const groups = z.array(z.object({ id: z.number(), name: z.string() }));

export function registerPeopleRsvpRoutes(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();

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
          "carries their `photoUrl` (null without a photo), attendance `kind`, their publicly visible `roles` (possibly none), their `enterprises` and one answer per RSVP offered; names follow the " +
          "caller's language. Never includes food intolerances, dietary notes or other personal data. Read-only, and " +
          "within the review-fixture boundary. Without `limit` everyone is returned; with `limit` (1..200) and `offset` " +
          "the response is one page ordered by surname plus `total`. Requires logistics statistics access.",
        response: {
          200: z.object({
            people: z.array(
              rsvpMember.extend({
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
    async (req) => {
      const { people, ...page } = await askedPeople(req.userId as number, req.query);
      return {
        ...page,
        people: await withPhotoUrls(getRequestAuthorizationContext(req), people),
      };
    },
  );
}
