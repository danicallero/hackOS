import { campaignAudienceSchema } from "@hackos/shared/campaign-audience";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { requireCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { campaignAudienceOptions, countCampaignAudience } from "./audience.js";
import {
  campaignListQuery,
  campaignParams,
  createCampaignBody,
  updateCampaignBody,
} from "./schemas.js";
import {
  createCampaign,
  getCampaign,
  listCampaigns,
  setCampaignStatus,
  updateCampaign,
} from "./service.js";

function actorOf(req: FastifyRequest): number {
  return req.userId as number;
}

export function registerCampaignRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const read = {
    ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_READ }),
    preHandler: requireCapability(CAPABILITIES.CAMPAIGNS_READ),
  };
  const write = {
    ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_WRITE }),
    preHandler: [requireCapability(CAPABILITIES.CAMPAIGNS_WRITE), idempotencyGuard],
  };

  r.get(
    "/api/campaigns",
    {
      ...read,
      schema: {
        querystring: campaignListQuery,
        summary: "List campaigns",
        description:
          "Campaigns of the viewed edition, newest first: one page (`limit` 1..200, 50 by default, and `offset`) plus `total`. `status` keeps only active or archived ones; without it both are listed (#1420).",
      },
    },
    async (req) => listCampaigns(actorOf(req), req.query),
  );

  r.post(
    "/api/campaigns",
    {
      ...write,
      schema: {
        body: createCampaignBody,
        summary: "Create a campaign",
        description:
          "Creates an active campaign in the viewed edition with a name (up to 120 characters, not unique) and an optional objective (up to 2000). A retry with the same `Idempotency-Key` returns the same campaign. Audited (H53, #1420).",
      },
    },
    async (req, reply) => {
      const campaign = await createCampaign(actorOf(req), req.body);
      reply.code(201);
      return campaign;
    },
  );

  r.get(
    "/api/campaigns/:id",
    {
      ...read,
      schema: {
        params: campaignParams,
        summary: "Read a campaign",
        description:
          "One campaign of the viewed edition, archived or not. Another edition's campaign answers 404 `campaign_not_found` (#1420).",
      },
    },
    async (req) => getCampaign(actorOf(req), req.params.id),
  );

  r.patch(
    "/api/campaigns/:id",
    {
      ...write,
      schema: {
        params: campaignParams,
        body: updateCampaignBody,
        summary: "Edit a campaign",
        description:
          "Changes the given fields and leaves the rest; a null or empty objective clears it. An archived campaign answers 409 `campaign_archived`. The audit entry names the changed fields, never their text; sending the current values changes and audits nothing (H53, #1420).",
      },
    },
    async (req) => updateCampaign(actorOf(req), req.params.id, req.body),
  );

  r.post(
    "/api/campaigns/:id/archive",
    {
      ...write,
      schema: {
        params: campaignParams,
        summary: "Archive a campaign",
        description:
          "Makes the campaign read-only until it is restored; nothing is deleted. Archiving an archived campaign returns it unchanged. Audited (H53, #1420).",
      },
    },
    async (req) => setCampaignStatus(actorOf(req), req.params.id, "archived"),
  );

  r.post(
    "/api/campaigns/:id/restore",
    {
      ...write,
      schema: {
        params: campaignParams,
        summary: "Restore an archived campaign",
        description:
          "Makes an archived campaign active and editable again. Restoring an active campaign returns it unchanged. Audited (H53, #1420).",
      },
    },
    async (req) => setCampaignStatus(actorOf(req), req.params.id, "active"),
  );

  r.get(
    "/api/campaigns/:id/audience/options",
    {
      ...read,
      schema: {
        params: campaignParams,
        summary: "List what an email audience can be built from",
        description:
          "The application forms of the campaign's edition and the publicly visible roles, by id and name, so building an audience needs no access to applications or role management. The other groups have fixed values (#1420).",
      },
    },
    async (req) => campaignAudienceOptions(actorOf(req), req.params.id),
  );

  r.post(
    "/api/campaigns/:id/audience/count",
    {
      ...access({
        kind: "capability",
        capability: CAPABILITIES.CAMPAIGNS_READ,
        emailVerification: "none",
      }),
      preHandler: [
        requireCapability(CAPABILITIES.CAMPAIGNS_READ),
        rateLimitGuard("campaign-audience-count", { windowSeconds: 60, max: 30 }, keyByUser),
      ],
      schema: {
        params: campaignParams,
        body: campaignAudienceSchema,
        summary: "Count an email audience",
        description:
          "How many people an audience reaches: everyone in at least one `include` group, minus everyone in any `exclude` group, limited to `languages` when given. It stores nothing. Each number is a range of five (`from` and `to`, both included), never names or addresses. A chosen form state, role or kind with fewer than five people is left out of every number and only counted in `smallGroups`. `leftOut` tells why people get no email. While `promotionalConsentApplied` is false, people without consent for promotional email still count as recipients, so the number is not final. An application decision that was not sent yet counts as `review`. A form or role that is not available answers 400 `campaign_audience_group_unavailable`. Limited to 30 requests per minute and person (H54, #1420).",
      },
    },
    async (req) => countCampaignAudience(actorOf(req), req.params.id, req.body),
  );
}
