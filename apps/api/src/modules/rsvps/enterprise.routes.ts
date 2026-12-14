import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import { requireEnterpriseAccess } from "../sponsors/access.js";
import { answerForMember, enterpriseRsvps } from "./enterprise.js";
import { rsvpItemSchema } from "./routes.js";

const memberItem = rsvpItemSchema.extend({ startsAt: z.string() });
const enterpriseParam = { source: "params", field: "id" } as const;
const id = z.coerce.number().int().positive();

export function registerEnterpriseRsvpRoutes(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const access = routeAccess({
    kind: "contextual",
    policy: "enterprise-access",
    resource: enterpriseParam,
  });

  api.get(
    "/api/enterprises/:id/rsvps",
    {
      preHandler: requireEnterpriseAccess(enterpriseParam),
      config: access,
      schema: {
        params: z.object({ id }),
        summary: "A company's members and their RSVPs",
        description:
          "For representatives of this company only (403 `not_enterprise_member` otherwise, including " +
          "sponsors:manage holders who are not linked to it). Every active member with the RSVPs offered to them " +
          "(same eligibility as GET /api/me/rsvps), names in the caller's language. `dietary` carries the member's " +
          "food intolerances and notes only when they are offered a meal, else null; returning any writes a " +
          "`sponsor_rsvps.dietary_read` audit row (refreshes coalesce).",
        response: {
          200: z.object({
            members: z.array(
              z.object({
                userId: z.number(),
                name: z.string().nullable(),
                surname: z.string().nullable(),
                dietary: z
                  .object({
                    intolerances: z.array(
                      z.object({ id: z.number(), label: z.record(z.string(), z.string()) }),
                    ),
                    notes: z.string().nullable(),
                  })
                  .nullable(),
                items: z.array(memberItem),
              }),
            ),
          }),
        },
      },
    },
    async (req) => enterpriseRsvps(req.userId as number, req.params.id),
  );

  api.put(
    "/api/enterprises/:id/rsvps/:userId/:activityId",
    {
      preHandler: [requireEnterpriseAccess(enterpriseParam), idempotencyGuard],
      config: access,
      schema: {
        params: z.object({ id, userId: id, activityId: id }),
        body: z.object({ answer: z.enum(["yes", "no", "unsure"]) }).strict(),
        summary: "Answer an RSVP for a company member",
        description:
          "A representative sets one answer of a member of their own company; nothing else about the member " +
          "can be changed. Same rules as PUT /api/me/rsvps: 409 `rsvp_locked` after closing, 403 " +
          "`rsvp_participants_excluded`, 400 `rsvp_not_offered`. 403 `not_enterprise_member` when the caller " +
          "is not linked to the company, 404 when the target is not. Writes one `rsvp.updated` audit row naming " +
          "the company in the same transaction and broadcasts `logistics.rsvp.updated`. Accepts `Idempotency-Key`. " +
          "Returns the member's items.",
        response: { 200: z.object({ items: z.array(memberItem) }) },
      },
    },
    async (req) =>
      answerForMember(
        req.userId as number,
        req.params.id,
        req.params.userId,
        req.params.activityId,
        req.body.answer,
      ),
  );
}
