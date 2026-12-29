import { DISCORD_RETURNS } from "@hackos/shared/discord-link";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../../../lib/capabilities.js";
import { idempotencyGuard } from "../../../lib/idempotency.js";
import { keyByUser, rateLimitGuard } from "../../../lib/rate-limit.js";
import { routeAccessOption } from "../../../lib/route-policy.js";
import { registerDiscordInteractions } from "../discord-commands/interactions.js";
import { actorOf } from "../route-access.js";
import {
  checkDiscordRoles,
  getDiscordAccount,
  linkDiscordAccount,
  startDiscordLink,
  unlinkDiscordAccount,
} from "./accounts.js";

const PATH = "/api/me/discord";
const access = routeAccessOption({ kind: "authenticated" });
const limit = rateLimitGuard("discord-account", { windowSeconds: 60, max: 20 }, keyByUser);

const status = z.object({
  isAvailable: z.boolean(),
  canLink: z.boolean(),
  username: z.string().nullable(),
  asked: z.enum(["role", "queue"]).nullable(),
  profileUrl: z.string().nullable(),
  serverUrl: z.string().nullable(),
  roles: z.array(
    z.object({
      ...{ id: z.string(), name: z.string(), color: z.string().nullable() },
      status: z.enum(["given", "pending", "outside"]),
    }),
  ),
});

export async function registerDiscordRoleRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    PATH,
    {
      ...access,
      preHandler: requireAuth,
      schema: {
        response: { 200: status },
        summary: "My Discord account and its roles",
        description:
          "The caller's linked Discord account (`username` and `profileUrl`, which opens their profile in Discord; null without one) and the roles of the edition's server that correspond to them, because they represent a company or hold a role of hackOS that is paired with one in the settings. `serverUrl` opens that server, in the channel where they used the command if it was in the last 15 minutes. `asked` is that command, while its answer waits for them to link the account. `outside` means that they are not in the server yet, and `pending` that Discord could not give it and hackOS tries again. `isAvailable` is false while the edition gives no roles. `canLink` says whether an account can be linked, which does not depend on the roles: it can also be shown on the public profile. Discord is not asked (H43, #935, #1420).",
      },
    },
    async (req) => getDiscordAccount(actorOf(req)),
  );

  r.post(
    `${PATH}/connect`,
    {
      ...access,
      preHandler: [requireAuth, limit],
      schema: {
        body: z
          .object({ returnTo: z.enum(DISCORD_RETURNS).optional() })
          .strict()
          .nullish(),
        response: { 200: z.object({ url: z.string() }) },
        summary: "Start linking my Discord account",
        description:
          "The page of Discord where the caller signs in and accepts that hackOS reads who they are (OAuth2, scope `identify`). It is only for them and lasts 15 minutes. Discord sends them back to `/discord-role` with a `code` and a `state`; `returnTo` travels in the `state` and names where that page goes on to (without it, it stays there and shows the roles; `app` is the mobile app, which finishes under its own session). 409 `discord_link_unavailable` when hackOS has no bot or secret, or for a review account; 503 when Discord fails or refuses the secret (H43, #935, #1420).",
      },
    },
    async (req) => startDiscordLink(actorOf(req), req.body?.returnTo),
  );

  r.post(
    PATH,
    {
      ...access,
      preHandler: [requireAuth, limit, idempotencyGuard],
      schema: {
        body: z
          .object({ code: z.string().min(1).max(500), state: z.string().min(1).max(500) })
          .strict(),
        response: { 200: status },
        summary: "Link my Discord account",
        description:
          "Finishes the link with what Discord sent back, and gives the roles that correspond at once. One Discord account goes with one person: the last one who signs in to it keeps it, and the previous one loses the link and the roles. The token of Discord is not stored. 400 `discord_link_failed` when the `state` is not the caller's or is old, or Discord does not accept the `code`; 409 `discord_link_unavailable`; 503 when Discord fails. A newly linked account starts hidden on the public profile. Audited (H43, H53, #1420).",
      },
    },
    async (req) => linkDiscordAccount(actorOf(req), req.body),
  );

  r.post(
    `${PATH}/check`,
    {
      ...access,
      preHandler: [requireAuth, limit, idempotencyGuard],
      schema: {
        response: { 200: status },
        summary: "Check my roles in Discord again",
        description:
          "Gives or takes the caller's roles now instead of in the next minute, and gives again one that somebody took away by hand in Discord. Without a linked account it changes nothing. A role given or taken is audited (H43, H53, #1420).",
      },
    },
    async (req) => checkDiscordRoles(actorOf(req)),
  );

  r.delete(
    PATH,
    {
      ...access,
      preHandler: [requireAuth, limit, idempotencyGuard],
      schema: {
        response: { 200: status },
        summary: "Unlink my Discord account",
        description:
          "Forgets the account and takes away the roles that hackOS gave it in the current edition; if Discord does not answer, it tries again by itself. Always possible, also while no roles are given. Audited (H43, H53, H54, #1420).",
      },
    },
    async (req) => unlinkDiscordAccount(actorOf(req)),
  );

  await registerDiscordInteractions(app);
}
