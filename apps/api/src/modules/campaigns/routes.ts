import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { requireCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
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
import { listCampaignChannels } from "./social/channels.js";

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
    "/api/campaigns/channels",
    {
      ...read,
      schema: {
        summary: "List the connected social channels",
        description:
          "The Instagram, LinkedIn and X accounts the organization connected at the social provider, the same in every edition, each `connected` or `needs_reconnection`. Read at most once a minute, failures included. Review accounts get an empty list. Answers 503 `social_provider_not_configured` or `social_provider_refused`, with the environment variable to fix in `details.variable`, or `social_provider_unavailable` (#1420).",
      },
    },
    async (req) => listCampaignChannels(actorOf(req)),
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
}
