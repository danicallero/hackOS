import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import { routeAccessOption } from "../../lib/route-policy.js";
import { actorOf } from "./route-access.js";
import { discordPeopleQuery } from "./schemas.js";
import { searchDiscordPeople } from "./social/discord-people.js";
import { chooseDiscordServer, getDiscordServer } from "./social/discord-server.js";

const access = { kind: "capability", capability: CAPABILITIES.EVENT_MANAGE } as const;

const discordId = z.string().min(1).max(20);

const discordServerBody = z
  .object({
    serverId: discordId.nullable(),
    sponsors: z
      .object({ channelId: discordId, roleId: discordId })
      .strict()
      .nullable()
      .default(null),
  })
  .strict();

export function registerDiscordRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/campaigns/discord",
    {
      ...routeAccessOption(access),
      preHandler: requireCapability(CAPABILITIES.EVENT_MANAGE),
      schema: {
        summary: "Read the Discord server of the edition",
        description:
          "Which Discord server campaigns publish in (`serverId`, null when none is chosen) and the deployment's bot: its name, the link that invites it with the permissions it needs, and the servers it is in. `bot` is null without `DISCORD_BOT_TOKEN`. `sponsors` is the channel where sponsors ask for their role and that role, null while it is off, and `sponsorOptions` has the channels and roles of the server that can be chosen: a role that the bot can give and that gives no power over the server. Its `inviteUrl` is there when the bot still needs the permission to manage roles. Discord is asked every time, so a server shows up as soon as someone invites the bot: 503 `social_provider_refused` when it refuses the token and `social_provider_unavailable` when it does not answer. The token is never returned (#1420).",
      },
    },
    async () => getDiscordServer(),
  );

  r.put(
    "/api/campaigns/discord",
    {
      ...routeAccessOption({ ...access, edition: "current" }),
      preHandler: [requireCapability(CAPABILITIES.EVENT_MANAGE), idempotencyGuard],
      schema: {
        body: discordServerBody,
        summary: "Choose the Discord server of the edition",
        description:
          "Campaigns publish in the channels of this server from now on; null turns Discord off for the edition. 400 `discord_server_unknown` when the bot is not in it. A post already prepared for a channel of another server cannot go out. `sponsors` turns on the role of the sponsors (H43): the bot leaves a message with a button in that channel, and takes it away when the channel changes or it is turned off. 400 `discord_sponsors_refused` for a channel or a role that is not in `sponsorOptions`, and 400 `discord_cannot_reach` when Discord cannot call this hackOS. Audited (H53, #1420).",
      },
    },
    async (req) => chooseDiscordServer(actorOf(req), req.body),
  );

  r.get(
    "/api/campaigns/discord/people",
    {
      ...routeAccessOption({ kind: "capability", capability: CAPABILITIES.CAMPAIGNS_WRITE }),
      preHandler: [
        requireCapability(CAPABILITIES.CAMPAIGNS_WRITE),
        rateLimitGuard("campaign-discord-people", { windowSeconds: 60, max: 60 }, keyByUser),
      ],
      schema: {
        querystring: discordPeopleQuery,
        summary: "Find people of the Discord server to notify in a post",
        description:
          "Up to 20 people of the edition's Discord server whose username or name in the server starts with `q`, for the `mentions` of a post. Bots are left out and nothing is stored. 503 `discord_server_not_chosen` without a server, and 503 with the reason when Discord fails. A review account finds nobody (H54). 60 a minute per person (H53, #1420).",
      },
    },
    async (req) => searchDiscordPeople(actorOf(req), req.query.q),
  );
}
