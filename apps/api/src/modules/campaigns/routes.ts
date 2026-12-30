import { campaignAudienceSchema } from "@hackos/shared/campaign-audience";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { getRequestAuthorizationContext, requireCapability } from "../../lib/capabilities.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { campaignAudienceOptions, countCampaignAudience } from "./audience.js";
import { findAudiencePeople } from "./audience-people.js";
import { actorOf, canRead, canSeeSend, canWrite } from "./route-access.js";
import {
  audiencePeopleQuery,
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

export function registerCampaignRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/campaigns",
    {
      ...canRead,
      schema: {
        querystring: campaignListQuery,
        summary: "List campaigns",
        description:
          "Campaigns of the viewed edition, newest first: one page (`limit` 1..200, 50 by default, and `offset`) plus `total`. `status` keeps only active or archived ones; without it both are listed. Each one says how many `emails`, `posts` and `pieces` it has, without canceled or archived ones, and `nextOutAt`, when its next scheduled email or post goes out (#1420).",
      },
    },
    async (req) => listCampaigns(actorOf(req), req.query),
  );

  r.post(
    "/api/campaigns",
    {
      ...canWrite,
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
      ...canRead,
      schema: {
        summary: "List the connected social channels",
        description:
          "The Instagram, LinkedIn and X accounts the organization connected at the social providers, the same in every edition, and the channels of the edition's Discord server that the bot can see. Each is `connected` or `needs_reconnection`, which in Discord means that the bot may not write there. Read at most once a minute, failures included. Review accounts get an empty list. A provider that fails only hides its own networks: `unavailable` names them with the reason, and is empty otherwise. When none answers, 503 `discord_server_not_chosen`, `social_provider_not_configured` or `social_provider_refused`, the last two with the environment variable to fix in `details.variable`, or `social_provider_unavailable` (#1420).",
      },
    },
    async (req) => listCampaignChannels(actorOf(req)),
  );

  r.get(
    "/api/campaigns/:id",
    {
      ...canRead,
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
      ...canWrite,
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
      ...canWrite,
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
      ...canWrite,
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
      ...canRead,
      schema: {
        params: campaignParams,
        summary: "List what an email audience can be built from",
        description:
          "The application forms of the campaign's edition, the publicly visible roles and the past editions, by id or key and name, so building an audience needs no access to role management. Reading a past edition needs `campaigns:past-editions`: `canUsePastEditions` tells whether the caller has it (#2139). Choosing by application needs `applications:review`: `canUseApplications` tells whether the caller has it. The other groups have fixed values (H54, #1420).",
      },
    },
    async (req) =>
      campaignAudienceOptions(getRequestAuthorizationContext(req), actorOf(req), req.params.id),
  );

  r.get(
    "/api/campaigns/:id/audience/people",
    {
      ...canSeeSend,
      preHandler: [
        canSeeSend.preHandler,
        rateLimitGuard("campaign-audience-people", { windowSeconds: 60, max: 120 }, keyByUser),
      ],
      schema: {
        params: campaignParams,
        querystring: audiencePeopleQuery,
        summary: "Find people to choose by hand for an email",
        description:
          "Active accounts to put in a `people` group of an audience, by name, surname or address (`q`, any order and without accents, up to 20), or the ones in `ids`, separated by commas, to name the people of a saved audience. An id that is missing from the answer is no longer available. It needs the permission to send, like seeing who receives an email. It does not say who agreed to promotional email: whoever did not gets nothing even when chosen by hand. A review account's campaign only finds review accounts. 120 a minute per person (H51, H54, #1420).",
      },
    },
    async (req) => findAudiencePeople(actorOf(req), req.params.id, req.query),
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
          "How many people an audience reaches: everyone in at least one `include` group, minus everyone in any `exclude` group, limited to `languages` when given. It stores nothing. Each number is a range of five (`from` and `to`, both included), never names or addresses. A chosen form state, role or kind with fewer than five people is left out of every number and only counted in `smallGroups`. People chosen by hand are never in the numbers. `leftOut` tells why people get no email. People who have not agreed to promotional email are left out as `no_consent`, unless `purpose` is `event`: information about the event, which cannot include past editions; `promotionalConsentApplied` says which. An application decision that was not sent yet counts as `review`. `editions` in `attendance` and `checked_in` lists the editions they read, the campaign's or past ones, and without it only the campaign's; a past one needs `campaigns:past-editions`, or the answer is 403 `campaign_audience_editions_forbidden` (#2139). `applied` is whoever sent an application to the campaign's edition, `access` whoever a role lets into it, and `place` whoever has a place thanks to an application, confirmed or not. A form, role or edition that is not available answers 400 `campaign_audience_group_unavailable`. A group `application`, `applied` or `place`, included or excluded, also needs `applications:review`; without it the answer is 403 `campaign_audience_application_forbidden`. Limited to 30 requests per minute and person (H54, #1420).",
      },
    },
    async (req) =>
      countCampaignAudience(
        getRequestAuthorizationContext(req),
        actorOf(req),
        req.params.id,
        req.body,
      ),
  );
}
