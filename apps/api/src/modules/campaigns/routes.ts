import { campaignAudienceSchema } from "@hackos/shared/campaign-audience";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { getRequestAuthorizationContext, requireCapability } from "../../lib/capabilities.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { campaignAudienceOptions, countCampaignAudience } from "./audience.js";
import { findAudiencePeople } from "./audience-people.js";
import { listCampaignCompanies } from "./companies.js";
import { copyCampaign } from "./copies.js";
import { actorOf, canRead, canSeeSend, canWrite } from "./route-access.js";
import {
  accountsQuery,
  audiencePeopleQuery,
  campaignParams,
  campaignsQuery,
  copyCampaignBody,
  createCampaignBody,
  starterParams,
  updateCampaignBody,
} from "./schemas.js";
import {
  createCampaign,
  deleteTemplate,
  getCampaign,
  listCampaigns,
  setCampaignStatus,
  updateCampaign,
} from "./service.js";
import { searchAccounts } from "./social/accounts.js";
import { listCampaignChannels } from "./social/channels.js";
import { addStarter, listStarters } from "./starters.js";

export function registerCampaignRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/campaigns",
    {
      ...canRead,
      schema: {
        querystring: campaignsQuery,
        summary: "List campaigns",
        description:
          "Campaigns of the viewed edition, newest first: one page (`limit` 1..200, 50 by default, and `offset`) plus `total`. `status` keeps only active or archived ones; without it both are listed. `template` is `false` by default: `true` lists the templates instead, and `all` both. Each one says how many `emails`, `posts` and `pieces` it has, without canceled or archived ones, and `nextOutAt`, when its next scheduled email or post goes out (#1420).",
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
          "Creates an active campaign in the viewed edition with a name (up to 120 characters, not unique) and an optional objective (up to 2000). With `isTemplate` it is a template: the same content and editors, but approving anything in it answers 409 `campaign_is_template`, so it never goes out. A retry with the same `Idempotency-Key` returns the same campaign (#1420).",
      },
    },
    async (req, reply) => {
      const campaign = await createCampaign(actorOf(req), req.body);
      reply.code(201);
      return campaign;
    },
  );

  r.get(
    "/api/campaigns/starters",
    {
      ...canRead,
      schema: {
        summary: "List the ready-made templates",
        description:
          "The templates hackOS brings, each with the `campaignId` of the template the edition already made from it, archived or not, or null (#1420).",
      },
    },
    async (req) => listStarters(actorOf(req)),
  );

  r.post(
    "/api/campaigns/starters/:starter",
    {
      ...canWrite,
      schema: {
        params: starterParams,
        summary: "Add a ready-made template to the edition",
        description:
          "Creates the edition's own template from a ready-made one, to change it freely, or returns the one it already made. `new_year` has two emails in the three languages with the drawing of Emilia: one for whoever has a place thanks to an application, which asks to release it if they cannot come (H15), and another for everybody else with access. Without `applications:review` the emails are left without an audience (H54, #1420).",
      },
    },
    async (req) =>
      addStarter(getRequestAuthorizationContext(req), actorOf(req), req.params.starter),
  );

  r.post(
    "/api/campaigns/:id/copy",
    {
      ...canWrite,
      schema: {
        params: campaignParams,
        body: copyCampaignBody,
        summary: "Copy a campaign",
        description:
          "Creates a campaign, or a template with `isTemplate`, with all another one has, archived or not: its objective, its uploaded files, the latest version of its pieces, and its emails and posts as drafts, with their audience and channel. Canceled and archived things stay out. Rendered files too, because a copy would not know which version they tell (H60): they are rendered again from the piece. `plannedOn` is the day its emails and posts are meant for. In a campaign that gets several of them, the name of each starts with the campaign's. An audience the caller could not choose leaves its email without one (H54, #1420).",
      },
    },
    async (req, reply) => {
      const auth = getRequestAuthorizationContext(req);
      const campaign = await copyCampaign(auth, actorOf(req), req.params.id, req.body);
      reply.code(201);
      return campaign;
    },
  );

  r.get(
    "/api/campaigns/companies",
    {
      ...canRead,
      schema: {
        summary: "List the companies a piece can show",
        description:
          "Every company of the viewed edition whose logo a piece can take, in the order of the public page. Hidden ones too, with `isPublic` false: a piece takes them only when `companies` names them, to prepare their announcement (H45, #2207).",
      },
    },
    async () => listCampaignCompanies(),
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
    "/api/campaigns/accounts",
    {
      ...access({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_WRITE }),
      preHandler: [
        requireCapability(CAPABILITIES.CAMPAIGNS_WRITE),
        rateLimitGuard("campaign-accounts", { windowSeconds: 60, max: 60 }, keyByUser),
      ],
      schema: {
        querystring: accountsQuery,
        summary: "Find an account to name in a post",
        description:
          "Companies (`company`) and people (`member`) that a LinkedIn post of `channelId` can link to, for its `mentions`. With the address of a profile or a page in `q`, LinkedIn is asked whose it is: nobody when it does not say. With a name, up to 8 that the posts of the edition already mention, because the provider cannot search by name. Always empty in the other networks: Instagram and X only need the handle in the text, and Discord has `GET /api/campaigns/discord/people`. 400 `campaign_channel_unknown`, 400 `campaign_account_lookup_refused` for a person when the connected account administers no page, and 503 when the provider fails. 60 a minute per person (#1420).",
      },
    },
    async (req) => searchAccounts(actorOf(req), req.query),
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
          "Changes the given fields and leaves the rest; a null or empty objective clears it. An archived campaign answers 409 `campaign_archived`. Sending the current values changes nothing (#1420).",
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

  r.delete(
    "/api/campaigns/:id",
    {
      ...canWrite,
      schema: {
        params: campaignParams,
        summary: "Delete a template",
        description:
          "Deletes for good a template, archived or not, with its emails, posts, pieces and files, and answers 204. What was copied from it stays. A campaign that is not a template answers 409 `campaign_not_template`: its emails, posts, pieces and files are deleted one by one, and what went out stays. Audited (H53, #1420).",
      },
    },
    async (req, reply) => {
      await deleteTemplate(actorOf(req), req.params.id);
      return reply.code(204).send();
    },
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
